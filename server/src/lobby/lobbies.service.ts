// Les salons : création, codes à 4 lettres, héros, réglages, lancement et boucle de jeu, départs et reconnexions.

import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  CATEGORIES,
  CODE_LENGTH,
  DIFFICULTIES,
  HEROES,
  isHero,
  GAME_LENGTHS,
  MAX_TEAM_SIZE,
  NAME_PATTERN,
  NAME_RULE,
  RECONNECT_GRACE_MS,
  type GameResult,
  type HeroId,
  type LobbyPlayer,
  type LobbySettings,
  type TeamId,
} from '@quiz/shared';
import { Game } from '../game/game';
import { StatsService } from '../stats/stats.service';
import { lobbyState, socketsOf, teamSize, type GameSocket, type Lobby, type Session } from './lobby';

/** Lettres des codes, sans celles qu'on confond avec un chiffre ou entre elles (I, L, O). */
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
/** Hors partie, un joueur qui ne revient pas après ce délai est retiré (rechargement de page toléré). */
const LOBBY_GRACE_MS = 5000;
/** La partie avance 10 fois par seconde (les étapes durent plusieurs secondes : c'est bien assez). */
const TICK_MS = 100;
/** Écart minimal entre deux envois de la partie déclenchés par les joueurs (le reste attend le tour de boucle). */
const MIN_SEND_GAP_MS = 50;

/**
 * Héros pour `player` dans le groupe `team` : le sien s'il n'est pas déjà pris par un autre membre du groupe,
 * sinon le premier libre. `player` vaut null pour un joueur pas encore entré.
 */
function freeHero(lobby: Lobby, team: TeamId, player: LobbyPlayer | null): HeroId {
  const taken = [...lobby.players.values()].filter((p) => p !== player && p.team === team).map((p) => p.hero);
  if (player && !taken.includes(player.hero)) return player.hero;
  // Un groupe compte au plus 4 joueurs, un par héros : il reste toujours un héros libre.
  return HEROES.find((h) => !taken.includes(h)) ?? HEROES[0];
}

/** Refus d'un code de salon inconnu (la passerelle compte ces refus pour limiter les essais). */
export const UNKNOWN_CODE = 'Aucun salon avec ce code.';
/** Refus d'une action de salon ou de partie quand le joueur n'est dans aucun salon. */
const NOT_IN_LOBBY = 'Vous n’êtes dans aucun salon.';

/** Demande refusée : le message est affiché au joueur. */
export class GameError extends Error {}

@Injectable()
export class LobbiesService {
  private readonly logger = new Logger(LobbiesService.name);

  constructor(private readonly stats: StatsService) {}
  private readonly sessions = new Map<string, Session>();
  /** Heure du dernier envoi de la partie, par salon. */
  private readonly lastSent = new WeakMap<Lobby, number>();
  private readonly lobbies = new Map<string, Lobby>();
  private gamesStarted = 0;

  // ---------- Connexions ----------

  /** Associe une connexion à sa session, nouvelle ou retrouvée grâce au jeton. */
  connect(socket: GameSocket, token: string) {
    let session = this.sessions.get(token);
    if (!session) {
      session = { token, playerId: randomUUID(), socket: null, lobby: null };
      this.sessions.set(token, session);
    }
    // L'ancienne connexion (onglet dupliqué, ou coupure pas encore détectée) est fermée. La session change de
    // connexion AVANT : sinon, la fermeture serait prise pour un départ du joueur.
    const previous = session.socket;
    session.socket = socket;
    // Rempli dès maintenant : l'envoi de la partie, plus bas, en a besoin (et la passerelle ensuite).
    socket.data.session = session;
    previous?.disconnect(true);
    clearTimeout(session.leaveTimer);
    socket.emit('server:welcome', { playerId: session.playerId });

    const { lobby, playerId } = session;
    if (!lobby) {
      socket.emit('lobby:state', null);
      return;
    }
    lobby.players.get(session)!.connected = true;
    lobby.game?.setConnected(playerId, true, Date.now());
    this.broadcastState(lobby);
    if (lobby.game) this.sendGame(lobby);
    if (lobby.lastResult?.players.some((p) => p.id === playerId)) socket.emit('game:over', lobby.lastResult);
  }

  /** Le joueur garde sa place un moment, le temps de revenir. */
  disconnect(socket: GameSocket, session: Session) {
    if (session.socket !== socket) return;
    session.socket = null;
    const { lobby, playerId } = session;
    if (!lobby) {
      this.sessions.delete(session.token);
      return;
    }
    lobby.players.get(session)!.connected = false;
    lobby.game?.setConnected(playerId, false, Date.now());
    this.broadcastState(lobby);
    this.leaveLater(session, lobby.game ? RECONNECT_GRACE_MS : LOBBY_GRACE_MS);
  }

  private leaveLater(session: Session, delayMs: number) {
    clearTimeout(session.leaveTimer);
    // Comme la boucle de jeu : une erreur dans un minuteur arrêterait tout le serveur, donc toutes les parties.
    session.leaveTimer = setTimeout(() => {
      try {
        this.leave(session);
      } catch (error) {
        this.logger.error('Départ du joueur en échec', error instanceof Error ? error.stack : error);
      }
    }, delayMs);
  }

  // ---------- Salon ----------

  create(session: Session, name: string, solo: boolean) {
    const lobby: Lobby = {
      code: this.newCode(),
      solo,
      players: new Map(),
      settings: { mode: 'coop', length: 'short', categories: CATEGORIES.map((c) => c.id), difficulty: 'normal' },
      gameNumber: 0,
      game: null,
      departed: new Map(),
      lastResult: null,
    };
    this.addPlayer(lobby, session, name);
    this.lobbies.set(lobby.code, lobby);
    this.logger.log(`Salon ${lobby.code} créé${solo ? ' (solo)' : ''}`);
  }

  /** Code du salon où le joueur attend, pour y inviter un ami. */
  inviteCode(session: Session): string {
    const { lobby } = session;
    if (!lobby) throw new GameError('Créez un salon pour y inviter un ami.');
    if (lobby.solo) throw new GameError('Une aventure en solo ne peut pas accueillir d’ami.');
    if (lobby.game) throw new GameError('La partie a déjà commencé.');
    return lobby.code;
  }

  join(session: Session, name: string, code: string) {
    const lobby = this.lobbies.get(code.trim().toUpperCase());
    if (!lobby || lobby.solo) throw new GameError(UNKNOWN_CODE);
    if (lobby.game) throw new GameError('La partie a déjà commencé.');
    this.addPlayer(lobby, session, name);
  }

  private addPlayer(lobby: Lobby, session: Session, rawName: string) {
    if (session.lobby) throw new GameError('Vous êtes déjà dans un salon.');
    // NFC, comme les comptes : un « é » écrit en deux caractères (e + accent) devient un seul et passe la règle.
    const name = rawName.trim().normalize('NFC');
    if (!NAME_PATTERN.test(name)) throw new GameError(NAME_RULE);
    // En course, le nouveau venu rejoint le groupe le moins nombreux.
    const team: TeamId = lobby.settings.mode === 'race' && teamSize(lobby, 1) < teamSize(lobby, 0) ? 1 : 0;
    if (teamSize(lobby, team) >= MAX_TEAM_SIZE) throw new GameError('Le salon est complet.');
    const isHost = lobby.players.size === 0;
    // Héros proposé : le premier que personne n'a encore pris dans le groupe.
    const hero = freeHero(lobby, team, null);
    lobby.players.set(session, { id: session.playerId, name, hero, team, isHost, connected: true });
    session.lobby = lobby;
    this.broadcastState(lobby);
  }

  /** Un héros n'est pris qu'une fois par groupe : chacun a son pouvoir. Reprendre le sien ne change rien. */
  setHero(session: Session, hero: unknown) {
    const { lobby, player } = this.waitingPlayer(session);
    if (!isHero(hero)) throw new GameError('Héros inconnu.');
    if (player.hero === hero) return;
    const owner = [...lobby.players.values()].find((p) => p !== player && p.team === player.team && p.hero === hero);
    if (owner) throw new GameError(`${owner.name} a déjà pris ce héros.`);
    player.hero = hero;
    this.broadcastState(lobby);
  }

  setTeam(session: Session, team: TeamId) {
    const { lobby, player } = this.waitingPlayer(session);
    if (lobby.settings.mode !== 'race') throw new GameError("Les groupes ne servent qu'en mode course.");
    if (player.team === team) return;
    if (teamSize(lobby, team) >= MAX_TEAM_SIZE) throw new GameError(`${MAX_TEAM_SIZE} joueurs maximum par groupe.`);
    player.team = team;
    // Son héros est déjà pris dans son nouveau groupe : il reçoit un héros libre.
    player.hero = freeHero(lobby, team, player);
    this.broadcastState(lobby);
  }

  setSettings(session: Session, settings: LobbySettings) {
    const { lobby, player } = this.waitingPlayer(session);
    if (!player.isHost) throw new GameError("Seul l'hôte peut changer les réglages.");
    const { mode, length, categories, difficulty } = settings;
    if (mode !== 'coop' && mode !== 'race') throw new GameError('Mode inconnu.');
    if (lobby.solo && mode !== 'coop') throw new GameError("La course se joue à plusieurs : créez un salon.");
    if (!DIFFICULTIES.some((d) => d.id === difficulty)) throw new GameError('Difficulté inconnue.');
    if (typeof length !== 'string' || !Object.hasOwn(GAME_LENGTHS, length)) throw new GameError('Longueur de partie inconnue.');
    const validCategories = CATEGORIES.map((c) => c.id).filter((id) => categories.includes(id));
    if (validCategories.length === 0) throw new GameError('Choisissez au moins une catégorie.');

    const players = [...lobby.players.values()];
    if (mode === 'coop' && players.length > MAX_TEAM_SIZE) throw new GameError(`L'aventure se joue à ${MAX_TEAM_SIZE} au plus.`);
    if (mode !== lobby.settings.mode) {
      // Passage en course : on répartit les joueurs en deux groupes. Retour en aventure : tout le monde ensemble.
      players.forEach((p, index) => (p.team = mode === 'race' ? ((index % 2) as TeamId) : 0));
      // Deux joueurs du même héros se retrouvent peut-être ensemble : le second en reçoit un libre.
      for (const p of players) p.hero = freeHero(lobby, p.team, p);
    }
    lobby.settings = { mode, length, categories: validCategories, difficulty };
    this.broadcastState(lobby);
  }

  /** Quitte le salon, volontairement ou faute d'être revenu à temps. */
  leave(session: Session) {
    const { lobby, playerId, socket } = session;
    if (!lobby) return;
    clearTimeout(session.leaveTimer);
    session.lobby = null;
    if (socket) socket.emit('lobby:state', null);
    else this.sessions.delete(session.token);

    const { game } = lobby;
    if (game) {
      game.abandon(playerId, Date.now());
      // On retient son compte : la partie lui sera comptée (comme une défaite) quand elle se terminera.
      lobby.departed.set(playerId, session.userId ?? null);
    }
    const { isHost } = lobby.players.get(session)!;
    lobby.players.delete(session);
    const others = [...lobby.players.values()];
    if (others.length === 0) {
      clearInterval(lobby.loop);
      // Le dernier joueur est parti en pleine partie : elle s'arrête ici, mais elle est quand même enregistrée.
      if (game) this.recordGame(lobby, game.finishNow(Date.now()));
      this.lobbies.delete(lobby.code);
      this.logger.log(`Salon ${lobby.code} fermé`);
      return;
    }
    // Nouvel hôte : de préférence un joueur qui n'est pas en pleine coupure.
    if (isHost) (others.find((p) => p.connected) ?? others[0]).isHost = true;
    this.broadcastState(lobby);
  }

  // ---------- Partie ----------

  /** Lance la partie, ou la suivante. */
  start(session: Session) {
    const { lobby, player } = this.waitingPlayer(session);
    if (!player.isHost) throw new GameError("Seul l'hôte peut lancer la partie.");
    if (lobby.settings.mode === 'race' && (teamSize(lobby, 0) === 0 || teamSize(lobby, 1) === 0))
      throw new GameError('Il faut au moins un joueur dans chaque groupe pour faire la course.');

    const game = new Game(lobby.settings, [...lobby.players.values()], Date.now());
    lobby.game = game;
    lobby.gameNumber = ++this.gamesStarted;
    lobby.lastResult = null;
    lobby.departed = new Map();
    // Un joueur en pleine coupure a maintenant droit au délai de reconnexion d'une partie, plus long.
    for (const [member, { connected }] of lobby.players) if (!connected) this.leaveLater(member, RECONNECT_GRACE_MS);
    lobby.loop = setInterval(() => {
      try {
        this.tick(lobby, game);
      } catch (error) {
        // Une erreur dans une partie ne doit pas arrêter les autres : ses joueurs reviennent au menu.
        this.logger.error(`Partie ${lobby.code} interrompue`, error instanceof Error ? error.stack : error);
        // La partie est oubliée avant les départs : un bug du serveur ne compte pas comme un abandon.
        clearInterval(lobby.loop);
        lobby.game = null;
        for (const member of [...lobby.players.keys()]) this.leave(member);
      }
    }, TICK_MS);
    this.broadcastState(lobby);
    this.sendGame(lobby);
    this.logger.log(`Partie lancée dans ${lobby.code} (${lobby.players.size} joueur(s), ${lobby.settings.mode})`);
  }

  vote(session: Session, choice: number) {
    this.play(session, (game, now) => game.vote(session.playerId, choice, now));
  }

  power(session: Session) {
    this.play(session, (game, now) => game.power(session.playerId, now));
  }

  /** Action d'un joueur pendant la partie : refusée avec son message d'erreur, ou envoyée à tous aussitôt. */
  private play(session: Session, act: (game: Game, now: number) => string | null) {
    const game = session.lobby?.game;
    // Pas de partie : soit le joueur n'est dans aucun salon, soit la partie n'a pas commencé ou vient de finir.
    if (!game) throw new GameError(session.lobby ? 'Aucune partie en cours.' : NOT_IN_LOBBY);
    const now = Date.now();
    const error = act(game, now);
    if (error) throw new GameError(error);
    // Envoyé tout de suite, sauf juste après un autre envoi : le tour de boucle suivant (100 ms au plus) s'en charge.
    // Sinon, un script qui change de vote en boucle faisait envoyer tout l'état (5 Ko) à chaque joueur, à chaque message.
    const lobby = session.lobby!;
    if (game.changed && now - (this.lastSent.get(lobby) ?? 0) >= MIN_SEND_GAP_MS) this.sendGame(lobby);
  }

  private tick(lobby: Lobby, game: Game) {
    if (game.tick(Date.now())) this.sendGame(lobby);
    if (!game.result) return;
    clearInterval(lobby.loop);
    lobby.game = null;
    lobby.lastResult = game.result;
    this.recordGame(lobby, game.result);
    for (const socket of socketsOf(lobby)) socket.emit('game:over', game.result);
    this.broadcastState(lobby);
    this.logger.log(`Partie terminée dans ${lobby.code}`);
  }

  /** Statistiques : enregistrées en arrière-plan, sans retarder la fin de partie. */
  private recordGame(lobby: Lobby, result: GameResult) {
    // Comptes des joueurs encore là, puis de ceux partis en cours de route.
    const accounts = new Map(lobby.departed);
    for (const member of lobby.players.keys()) accounts.set(member.playerId, member.userId ?? null);
    void this.stats.recordMatch({ result, settings: lobby.settings, solo: lobby.solo, accounts });
  }

  /** Envoie à chaque joueur la partie telle qu'il la voit. */
  private sendGame(lobby: Lobby) {
    const { game } = lobby;
    if (!game) return;
    game.takeChanged(); // Déjà envoyé : le prochain tour de boucle n'a pas à le renvoyer.
    const now = Date.now();
    this.lastSent.set(lobby, now);
    for (const socket of socketsOf(lobby)) {
      const view = game.viewFor(socket.data.session.playerId, now);
      if (view) socket.emit('game:state', view);
    }
  }

  // ---------- Outils ----------

  private broadcastState(lobby: Lobby) {
    const state = lobbyState(lobby);
    for (const socket of socketsOf(lobby)) socket.emit('lobby:state', state);
  }

  /** Le salon de ce joueur, si la partie n'a pas commencé. */
  private waitingPlayer(session: Session) {
    const { lobby } = session;
    if (!lobby) throw new GameError(NOT_IN_LOBBY);
    if (lobby.game) throw new GameError('La partie est en cours.');
    return { lobby, player: lobby.players.get(session)! };
  }

  private newCode(): string {
    let code: string;
    do {
      code = Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join('');
    } while (this.lobbies.has(code));
    return code;
  }
}
