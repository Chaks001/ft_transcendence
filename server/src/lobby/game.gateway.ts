// Point d'entrée temps réel : toutes les connexions Socket.IO arrivent ici.
// Le gateway ne contient pas de logique de jeu. Il vérifie les messages reçus (un client peut envoyer n'importe quoi,
// d'où les types `unknown`) et les transmet au service des salons.

import { OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit, SubscribeMessage, WebSocketGateway } from '@nestjs/websockets';
import { ANGEL_GIFTS, type AngelGift, type ClientToServerEvents, type HeroId, type LobbySettings, type Reply } from '@quiz/shared';
import { AccountsService } from '../accounts/accounts.service';
import { readCookie, SESSION_COOKIE } from '../accounts/cookies';
import { FriendsService } from '../friends/friends.service';
import { GameError, LobbiesService } from './lobbies.service';
import type { GameServer, GameSocket } from './lobby';

/** Comme `@SubscribeMessage`, mais n'accepte que les événements déclarés dans le protocole partagé. */
const On = (event: keyof ClientToServerEvents) => SubscribeMessage(event);

/** Jeton de session : l'identifiant aléatoire (UUID) que génère et garde l'onglet du joueur. */
const TOKEN_PATTERN = /^[0-9a-f-]{36}$/;

// Ping rapproché : une coupure est détectée en 10 s au plus. Les messages des joueurs sont minuscules.
@WebSocketGateway({ pingInterval: 5000, pingTimeout: 5000, maxHttpBufferSize: 10_000 })
export class GameGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  constructor(
    private readonly lobbies: LobbiesService,
    private readonly accounts: AccountsService,
    private readonly friends: FriendsService,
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
      socket.data.session.userId = user?.id ?? null;
      // L'onglet a pu se fermer pendant la lecture du compte : il ne faut pas le compter en ligne.
      if (user && socket.connected) await this.friends.connected(user.id, socket);
    } catch {
      // Base indisponible : le joueur joue en invité.
      socket.data.session.userId = null;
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
  join({ data }: GameSocket, payload: { name: unknown; code: unknown }) {
    return reply(() => this.lobbies.join(data.session, asString(payload?.name), asString(payload?.code)));
  }

  @On('lobby:setHero')
  setHero({ data }: GameSocket, hero: unknown) {
    return reply(() => this.lobbies.setHero(data.session, asString(hero) as HeroId));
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
      this.lobbies.setSettings(data.session, { mode: s.mode!, categories: s.categories, difficulty: s.difficulty! });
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

  @On('game:angelVote')
  angelVote({ data }: GameSocket, gift: unknown) {
    return reply(() => {
      if (typeof gift !== 'string' || !Object.hasOwn(ANGEL_GIFTS, gift)) throw new GameError('Choix invalide.');
      this.lobbies.angelVote(data.session, gift as AngelGift);
    });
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

function asString(value: unknown): string {
  if (typeof value !== 'string') throw new GameError('Valeur invalide.');
  return value;
}

function asInteger(value: unknown): number {
  if (!Number.isInteger(value)) throw new GameError('Valeur invalide.');
  return value as number;
}
