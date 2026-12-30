// Point d'entrée temps réel : toutes les connexions Socket.IO arrivent ici.
// Le gateway ne contient pas de logique de jeu. Il vérifie les messages reçus (un client peut envoyer n'importe quoi,
// d'où les types `unknown`) et les transmet au service des salons.

import { Logger } from '@nestjs/common';
import { OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit, SubscribeMessage, WebSocketGateway } from '@nestjs/websockets';
import { type ClientToServerEvents, type LobbySettings, type Reply } from '@quiz/shared';
import { AccountsService } from '../accounts/accounts.service';
import { readCookie, SESSION_COOKIE } from '../accounts/cookies';
import { ChatService } from '../chat/chat.service';
import { isDbId } from '../db-id';
import { FailureLimit } from '../failure-limit';
import { FriendsError, FriendsService } from '../friends/friends.service';
import { PresenceService } from '../friends/presence.service';
import { GameError, LobbiesService, UNKNOWN_CODE } from './lobbies.service';
import type { GameServer, GameSocket } from './lobby';

/** Comme `@SubscribeMessage`, mais n'accepte que les événements déclarés dans le protocole partagé. */
const On = (event: keyof ClientToServerEvents) => SubscribeMessage(event);

/**
 * Codes de salon inconnus essayés par une même adresse IP : au plus 10 par minute. Sans limite, un script
 * essayait les 279 841 codes possibles en une quinzaine de secondes et entrait chez des inconnus.
 */
const MAX_WRONG_CODES = 10;
const WRONG_CODE_WINDOW_MS = 60_000;

/**
 * « Lu » et « … écrit » : chacun lance une requête en base. Le vrai client en envoie peu (« écrit » au plus toutes
 * les 2 s) ; au-delà de 20 en 5 s par connexion, les suivants sont ignorés (un script en envoyait des milliers par seconde).
 */
const MAX_CHAT_SIGNALS = 20;
const CHAT_SIGNAL_WINDOW_MS = 5000;

/** Jeton de session : l'identifiant aléatoire (UUID, crypto.randomUUID) que génère et garde l'onglet du joueur. */
const TOKEN_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Ping rapproché : une coupure est détectée en 10 s au plus. Les messages des joueurs sont minuscules.
@WebSocketGateway({ pingInterval: 5000, pingTimeout: 5000, maxHttpBufferSize: 10_000 })
export class GameGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  private readonly wrongCodes = new FailureLimit(MAX_WRONG_CODES, WRONG_CODE_WINDOW_MS);
  /** Signaux du chat récents, par connexion (oubliés avec elle). */
  private readonly chatSignals = new WeakMap<GameSocket, { since: number; count: number }>();

  constructor(
    private readonly lobbies: LobbiesService,
    private readonly accounts: AccountsService,
    private readonly friends: FriendsService,
    private readonly presence: PresenceService,
    private readonly chat: ChatService,
  ) {}

  afterInit(server: GameServer) {
    // Refuse les connexions sans jeton valide.
    server.use((socket, next) => {
      const { token } = socket.handshake.auth;
      next(typeof token === 'string' && TOKEN_PATTERN.test(token) ? undefined : new Error('Jeton de session invalide'));
    });
  }

  handleConnection(socket: GameSocket) {
    this.lobbies.connect(socket, socket.handshake.auth.token);
    void this.linkAccount(socket);
  }

  /**
   * Retrouve le compte du joueur grâce au cookie de session (le navigateur l'envoie avec la connexion),
   * et le marque en ligne pour ses amis.
   */
  private async linkAccount(socket: GameSocket) {
    try {
      const user = await this.accounts.userOfSession(readCookie(socket.handshake, SESSION_COOKIE));
      // Une connexion plus récente de la même session (après une connexion ou une déconnexion du compte) a pu finir
      // sa lecture avant celle-ci : c'est elle qui dit le bon compte, on n'écrase pas.
      if (socket.data.session.socket !== socket) return;
      socket.data.session.userId = user?.id ?? null;
      // L'onglet a pu se fermer pendant la lecture du compte : il ne faut pas le compter en ligne.
      if (user && socket.connected) await this.friends.connected(user.id, socket);
    } catch {
      // Base indisponible : le joueur joue en invité.
      if (socket.data.session.socket === socket) socket.data.session.userId = null;
    }
  }

  handleDisconnect(socket: GameSocket) {
    this.lobbies.disconnect(socket, socket.data.session);
    // Base indisponible : ses amis ne sont pas prévenus, ce n'est pas grave.
    this.friends.disconnected(socket).catch(() => {});
  }

  // La valeur retournée par chaque méthode est la réponse envoyée au client (l'« accusé de réception »).

  @On('client:ping')
  ping() {
    return true;
  }

  @On('lobby:solo')
  solo({ data }: GameSocket, payload: { name: unknown }) {
    return reply(() => this.lobbies.create(data.session, asString(payload?.name), true));
  }

  @On('lobby:create')
  create({ data }: GameSocket, payload: { name: unknown }) {
    return reply(() => this.lobbies.create(data.session, asString(payload?.name), false));
  }

  @On('lobby:join')
  join(socket: GameSocket, payload: { name: unknown; code: unknown }) {
    const ip = clientAddress(socket);
    if (this.wrongCodes.blocked(ip)) return { ok: false, error: 'Trop de codes essayés. Réessayez dans une minute.' };
    const answer = reply(() => this.lobbies.join(socket.data.session, asString(payload?.name), asString(payload?.code)));
    if (!answer.ok && answer.error === UNKNOWN_CODE) this.wrongCodes.failed(ip);
    return answer;
  }

  @On('lobby:setHero')
  setHero({ data }: GameSocket, hero: unknown) {
    return reply(() => this.lobbies.setHero(data.session, hero));
  }

  @On('lobby:setTeam')
  setTeam({ data }: GameSocket, team: unknown) {
    return reply(() => {
      if (team !== 0 && team !== 1) throw new GameError('Groupe inconnu.');
      this.lobbies.setTeam(data.session, team);
    });
  }

  @On('lobby:setSettings')
  setSettings({ data }: GameSocket, settings: unknown) {
    return reply(() => {
      const s = settings as Partial<LobbySettings> | null;
      if (!s || !Array.isArray(s.categories) || !s.categories.every((c) => typeof c === 'string')) throw new GameError('Réglages invalides.');
      this.lobbies.setSettings(data.session, { mode: s.mode!, length: s.length!, categories: s.categories, difficulty: s.difficulty! });
    });
  }

  @On('lobby:start')
  start({ data }: GameSocket) {
    return reply(() => this.lobbies.start(data.session));
  }

  @On('lobby:leave')
  leave({ data }: GameSocket) {
    this.lobbies.leave(data.session);
  }

  @On('game:vote')
  vote({ data }: GameSocket, choice: unknown) {
    return reply(() => this.lobbies.vote(data.session, asInteger(choice)));
  }

  @On('game:power')
  power({ data }: GameSocket) {
    return reply(() => this.lobbies.power(data.session));
  }

  // ---------- Chat privé (comptes seulement) ----------

  @On('chat:send')
  send(socket: GameSocket, payload: { to: unknown; text: unknown }) {
    return replyAsync(async () => this.chat.send(await this.verifiedAccount(socket), asId(payload?.to), asString(payload?.text)));
  }

  @On('chat:invite')
  invite(socket: GameSocket, payload: { to: unknown }) {
    return replyAsync(async () => {
      const from = await this.verifiedAccount(socket);
      // Le code est lu avant l'envoi : une erreur (pas de salon, partie lancée) arrête tout.
      await this.chat.invite(from, asId(payload?.to), this.lobbies.inviteCode(socket.data.session));
    });
  }

  @On('chat:read')
  async read(socket: GameSocket, payload: { from: unknown }) {
    const userId = this.presence.userOfSocket(socket);
    if (userId !== null && isDbId(payload?.from) && !this.tooManySignals(socket)) await this.chat.markRead(userId, payload.from).catch(() => {});
  }

  @On('chat:typing')
  async typing(socket: GameSocket, payload: { to: unknown }) {
    const userId = this.presence.userOfSocket(socket);
    if (userId !== null && isDbId(payload?.to) && !this.tooManySignals(socket)) await this.chat.typing(userId, payload.to).catch(() => {});
  }

  /** Compte un signal du chat (« lu », « écrit ») de cette connexion. Vrai s'il dépasse la limite : on l'ignore. */
  private tooManySignals(socket: GameSocket, now = Date.now()): boolean {
    let window = this.chatSignals.get(socket);
    if (!window || now - window.since >= CHAT_SIGNAL_WINDOW_MS) {
      window = { since: now, count: 0 };
      this.chatSignals.set(socket, window);
    }
    return ++window.count > MAX_CHAT_SIGNALS;
  }

  /**
   * Compte de cette connexion, revérifié en base avant d'agir en son nom (envoyer un message, inviter).
   * Le compte n'est lu qu'à l'ouverture de la connexion : la session a pu être fermée depuis (« Se déconnecter »
   * dans un autre onglet, session expirée). La connexion n'est alors plus liée au compte, qui passe hors ligne.
   */
  private async verifiedAccount(socket: GameSocket): Promise<number> {
    const userId = this.account(socket);
    const user = await this.accounts.userOfSession(readCookie(socket.handshake, SESSION_COOKIE));
    if (user?.id === userId) return userId;
    await this.friends.disconnected(socket);
    throw new GameError('Vous n’êtes plus connecté. Reconnectez-vous.');
  }

  /** Compte de cette connexion ; un invité ne peut pas discuter. */
  private account(socket: GameSocket): number {
    const userId = this.presence.userOfSocket(socket);
    if (userId === null) throw new GameError('Connectez-vous pour discuter avec vos amis.');
    return userId;
  }
}

const logger = new Logger('Passerelle');

/**
 * Comme `reply`, pour une demande qui attend la base de données. Les refus du chat sont des `FriendsError`.
 * Une autre erreur (base indisponible…) est notée dans les journaux, et le joueur reçoit tout de suite une
 * réponse : sans elle, son navigateur attendait 5 s pour rien avant « Le serveur ne répond pas ».
 */
async function replyAsync(action: () => Promise<void>): Promise<Reply> {
  try {
    await action();
    return { ok: true };
  } catch (error) {
    if (error instanceof GameError || error instanceof FriendsError) return { ok: false, error: error.message };
    logger.error('Demande en échec', error instanceof Error ? error.stack : error);
    return { ok: false, error: 'Le serveur a un problème. Réessayez dans un moment.' };
  }
}

/** Exécute une demande et prépare la réponse pour le client : réussite, ou message d'erreur. */
function reply(action: () => void): Reply {
  try {
    action();
    return { ok: true };
  } catch (error) {
    if (error instanceof GameError) return { ok: false, error: error.message };
    throw error;
  }
}

/** Adresse IP du joueur : derrière nginx, il la donne dans X-Real-IP (le port du serveur n'est pas ouvert dehors). */
function clientAddress(socket: GameSocket): string {
  const forwarded = socket.handshake.headers['x-real-ip'];
  return (typeof forwarded === 'string' && forwarded) || socket.handshake.address;
}

function asString(value: unknown): string {
  if (typeof value !== 'string') throw new GameError('Valeur invalide.');
  return value;
}

function asInteger(value: unknown): number {
  if (!Number.isInteger(value)) throw new GameError('Valeur invalide.');
  return value as number;
}

/** Identifiant d'un compte : trop grand pour la base, il ferait échouer la requête au lieu d'un simple refus. */
function asId(value: unknown): number {
  if (!isDbId(value)) throw new GameError('Valeur invalide.');
  return value;
}
