// Ce que le serveur retient sur les joueurs connectés et sur les salons.

import type { Server, Socket } from 'socket.io';
import type { ClientToServerEvents, GameResult, LobbyPlayer, LobbySettings, LobbyState, ServerToClientEvents, TeamId } from '@quiz/shared';
import type { Game } from '../game/game';

type NoEvents = Record<string, never>;
/** Connexion d'un joueur. `socket.data.session` est rempli à la connexion. */
export type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, NoEvents, { session: Session }>;
export type GameServer = Server<ClientToServerEvents, ServerToClientEvents, NoEvents, { session: Session }>;

/**
 * Un joueur, reconnu grâce au jeton aléatoire que garde son onglet : il retrouve ainsi
 * sa place après un rechargement de la page ou une coupure du réseau.
 */
export interface Session {
  token: string;
  playerId: string;
  /** Connexion actuelle (null pendant une coupure). */
  socket: GameSocket | null;
  lobby: Lobby | null;
  /** Compte du joueur, lu dans le cookie à chaque connexion (null : invité). Sert aux statistiques. */
  userId?: number | null;
  /** Minuteur qui retire le joueur de son salon s'il ne revient pas à temps. */
  leaveTimer?: NodeJS.Timeout;
}

/** Un groupe de joueurs et sa partie. Il reste ouvert après la partie, pour rejouer. */
export interface Lobby {
  code: string;
  solo: boolean;
  players: Map<Session, LobbyPlayer>;
  settings: LobbySettings;
  /** Numéro de la dernière partie lancée ici (0 : aucune). */
  gameNumber: number;
  /** Partie en cours, s'il y en a une, et le minuteur qui la fait avancer. */
  game: Game | null;
  loop?: NodeJS.Timeout;
  /** Comptes des joueurs partis pendant la partie en cours (identifiant du joueur → compte, ou null pour un invité). */
  departed: Map<string, number | null>;
  /** Résultat de la dernière partie, renvoyé à qui se reconnecte après la fin. */
  lastResult: GameResult | null;
}

/** Ce que les joueurs voient du salon. */
export function lobbyState({ code, solo, game, gameNumber, players, settings }: Lobby): LobbyState {
  return { code, solo, status: game ? 'playing' : 'lobby', gameNumber, players: [...players.values()], settings };
}

/** Connexions des joueurs présents (un joueur en pleine coupure n'en a pas). */
export function socketsOf(lobby: Lobby): GameSocket[] {
  return [...lobby.players.keys()].flatMap((session) => session.socket ?? []);
}

export function teamSize(lobby: Lobby, team: TeamId): number {
  return [...lobby.players.values()].filter((p) => p.team === team).length;
}
