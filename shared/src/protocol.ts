// Messages échangés entre le client et le serveur (Socket.IO).
// Les deux côtés importent ce fichier : renommer un message ou changer son contenu ici casse la compilation
// de l'autre côté, au lieu de provoquer un bug silencieux.

import type { AngelGift, BiomeId, CategoryId, Difficulty, GameLength, HeroId, Mode, MonsterId, MonsterRank, TeamId } from './rules';
import type { ChatMessage } from './chat';

// ---------- Salon ----------

/** Pseudo accepté (lettres accentuées comprises). Vérifié par le client, puis par le serveur. */
export const NAME_MAX_LENGTH = 16;
export const NAME_PATTERN = new RegExp(`^[\\p{L}\\p{N} _.-]{2,${NAME_MAX_LENGTH}}$`, 'u');
export const NAME_RULE = `Le pseudo doit faire 2 à ${NAME_MAX_LENGTH} caractères : lettres, chiffres, espaces, points et tirets.`;

/** Longueur du code à donner à ses amis pour rejoindre un salon. */
export const CODE_LENGTH = 4;

export interface LobbyPlayer {
  id: string;
  name: string;
  hero: HeroId;
  team: TeamId;
  isHost: boolean;
  connected: boolean;
}

export interface LobbySettings {
  mode: Mode;
  length: GameLength;
  categories: CategoryId[];
  difficulty: Difficulty;
}

/** Un salon et ses joueurs. Il reste ouvert pendant et après la partie, pour rejouer. */
export interface LobbyState {
  code: string;
  /** Aventure en solo : personne d'autre ne peut entrer. */
  solo: boolean;
  status: 'lobby' | 'playing';
  /** Numéro de la dernière partie lancée ici (0 : aucune). Deux parties n'ont jamais le même. */
  gameNumber: number;
  players: LobbyPlayer[];
  settings: LobbySettings;
}

/** Réponse du serveur à une demande. `error` est un message à afficher tel quel. */
export type Reply = { ok: true } | { ok: false; error: string };
export type Ack = (reply: Reply) => void;

// ---------- Partie ----------

/**
 * Étape d'un groupe :
 * - walk : le groupe marche vers la rencontre suivante ;
 * - question : chacun vote en secret ;
 * - reveal : votes dévoilés, coup porté ;
 * - angel / angelReveal : choix du cadeau de l'ange, puis cadeau reçu ;
 * - won / lost : boss final vaincu, ou plus de cœurs.
 */
export type Phase = 'walk' | 'question' | 'reveal' | 'angel' | 'angelReveal' | 'won' | 'lost';

/** Une étape du parcours, dans un décor. `count` : nombre de monstres (un groupe s'il y en a plusieurs). */
export type PathStep = ({ kind: 'monster'; monster: MonsterId; rank: MonsterRank; count: number } | { kind: 'angel' }) & { biome: BiomeId };

export interface MonsterView {
  id: MonsterId;
  name: string;
  rank: MonsterRank;
  /** Nombre de monstres au départ ; il en reste autant que de cœurs pour un groupe (1 cœur chacun). */
  count: number;
  hearts: number;
  maxHearts: number;
}

export interface QuestionView {
  /** Numéro de la question dans la partie (à partir de 1). */
  number: number;
  category: CategoryId;
  difficulty: Difficulty;
  text: string;
  /** Image de la question (chemin dans /assets/quiz/), s'il y en a une. */
  image?: string;
  /** 4 réponses, ou 2 pour une question à deux choix. */
  choices: string[];
  /** Réponses retirées par le Mage (on ne peut plus voter pour elles). */
  removed: number[];
  /** Le Chevalier a levé son bouclier pour cette question. */
  shield: boolean;
  /** La Chasseresse a encoché une flèche pour cette question. */
  arrow: boolean;
}

export interface RevealView {
  correct: number;
  /** Réponse retenue par le groupe, ou null : égalité ou aucun vote. */
  teamAnswer: number | null;
  /**
   * hit : le groupe frappe le monstre. hurt : le monstre frappe le groupe.
   * parry : égalité où figure la bonne réponse, le groupe pare le coup et personne n'est touché.
   */
  outcome: 'hit' | 'hurt' | 'parry';
  /** Cœurs retirés : au monstre (hit) ou au groupe (hurt), 0 pour une parade. 2 quand tout le groupe est d'accord, ou contre un boss. */
  damage: number;
  /** Vrai si ce coup (ou la flèche) a vaincu le monstre. */
  killed: boolean;
  /** Bouclier levé : une mauvaise réponse ne coûte pas de cœur. */
  shield: boolean;
  /** Flèche tirée : le monstre perd un cœur de plus, quelle que soit la réponse. */
  arrow: boolean;
  /** Vote de chaque joueur (null : pas de vote). */
  votes: Record<string, number | null>;
}

export interface TeamPlayerView {
  id: string;
  name: string;
  hero: HeroId;
  connected: boolean;
  /** A voté pour la question ou l'ange en cours (on ne dit pas quoi avant la révélation). */
  voted: boolean;
  xp: number;
  /** A déjà lancé le pouvoir de son héros (une fois par partie). */
  powerUsed: boolean;
}

/**
 * Comment un groupe a gagné : il a vaincu l'Archimage (« boss »), ou, en course, le groupe adverse est tombé
 * (plus de cœurs) ou a quitté la partie.
 */
export type Victory = 'boss' | 'rivalFell' | 'rivalLeft';

/** Un groupe tel que le voit un joueur. Les questions et les votes d'un groupe adverse ne sont pas envoyés. */
export interface TeamView {
  team: TeamId;
  name: string;
  players: TeamPlayerView[];
  hearts: number;
  maxHearts: number;
  path: PathStep[];
  /** Étape en cours dans `path`. */
  step: number;
  phase: Phase;
  /** Si le groupe a gagné : comment (null sinon). */
  victory: Victory | null;
  /** Temps restant et durée totale de l'étape, en ms. */
  phaseRemainingMs: number;
  phaseDurationMs: number;
  /** Augmente à chaque changement d'étape : le client sait ainsi quand jouer une animation. */
  beat: number;
  /** Monstre en face (ou celui vers lequel le groupe marche). */
  monster: MonsterView | null;
  question: QuestionView | null;
  reveal: RevealView | null;
  /** Votes pour l'ange, dévoilés avec le cadeau. */
  angelVotes: Record<string, AngelGift | null> | null;
  angelGift: AngelGift | null;
  correctAnswers: number;
}

/** L'état de la partie vu par un joueur, envoyé à chaque changement. */
export interface GameView {
  mode: Mode;
  you: { id: string; vote: number | null; angelVote: AngelGift | null };
  /** Le groupe du joueur d'abord, puis le groupe adverse en mode course. */
  teams: TeamView[];
}

export interface GameResult {
  mode: Mode;
  /** Groupe gagnant. En aventure : 0 si le boss final est vaincu, sinon null. */
  winner: TeamId | null;
  teams: { team: TeamId; name: string; won: boolean; victory: Victory | null; step: number; pathLength: number }[];
  /** `left` : le joueur a quitté la partie avant la fin (elle compte comme une défaite pour lui). */
  players: { id: string; name: string; hero: HeroId; team: TeamId; xp: number; correct: number; answered: number; left: boolean }[];
  durationMs: number;
}

// ---------- Événements ----------

/** Ce que le serveur envoie au client. */
export interface ServerToClientEvents {
  /** Juste après la connexion : l'identifiant du joueur, le même à chaque reconnexion. */
  'server:welcome': (payload: { playerId: string }) => void;
  /** null : le joueur n'est dans aucun salon. */
  'lobby:state': (state: LobbyState | null) => void;
  'game:state': (view: GameView) => void;
  'game:over': (result: GameResult) => void;
  /** Les amis ou les demandes du compte ont changé (ou un ami s'est connecté) : le client recharge GET /api/friends. */
  'friends:changed': () => void;
  /** Un message privé, envoyé ou reçu (l'expéditeur le reçoit aussi, dans tous ses onglets). */
  'chat:message': (message: ChatMessage) => void;
  /** `by` a lu tous les messages qu'on lui a envoyés jusqu'à `at`. */
  'chat:read': (payload: { by: number; at: string }) => void;
  /** `from` est en train d'écrire au compte. */
  'chat:typing': (payload: { from: number }) => void;
}

/** Ce que le client envoie au serveur. */
export interface ClientToServerEvents {
  /** Le client mesure le temps que met la réponse à revenir. */
  'client:ping': (ack: (pong: true) => void) => void;
  'lobby:solo': (payload: { name: string }, ack: Ack) => void;
  'lobby:create': (payload: { name: string }, ack: Ack) => void;
  'lobby:join': (payload: { name: string; code: string }, ack: Ack) => void;
  'lobby:setHero': (hero: HeroId, ack: Ack) => void;
  'lobby:setTeam': (team: TeamId, ack: Ack) => void;
  'lobby:setSettings': (settings: LobbySettings, ack: Ack) => void;
  'lobby:start': (ack: Ack) => void;
  'lobby:leave': () => void;
  /** Vote pour une réponse (0 à 3), modifiable jusqu'à la fin du temps. */
  'game:vote': (choice: number, ack: Ack) => void;
  'game:angelVote': (gift: AngelGift, ack: Ack) => void;
  /** Lance le pouvoir de son héros (une fois par partie, pendant une question). */
  'game:power': (ack: Ack) => void;
  /** Message privé à un ami (compte connecté). */
  'chat:send': (payload: { to: number; text: string }, ack: Ack) => void;
  /** Invite un ami dans le salon où l'on attend. */
  'chat:invite': (payload: { to: number }, ack: Ack) => void;
  /** Le compte a lu les messages de cet ami. */
  'chat:read': (payload: { from: number }) => void;
  /** Le compte est en train d'écrire à cet ami (envoyé au plus toutes les 2 s). */
  'chat:typing': (payload: { to: number }) => void;
}
