// Statistiques des joueurs : succès, classements, et réponses de l'API /api/stats.
// Les calculs sont ici, sans base de données : le serveur les utilise, et les tests les vérifient directement.

import type { Difficulty, HeroId, Mode } from './rules';
import { XP_PER_LEVEL } from './rules';

// ---------- Succès ----------

/** Seuils des succès. */
export const FLAWLESS_MIN_QUESTIONS = 5;
export const REGULAR_GAMES = 10;
export const SCHOLAR_CORRECT = 100;

/** Les succès, dans l'ordre d'affichage. Pour en ajouter un : une ligne ici, et sa règle dans `unlockedBy`. */
export const ACHIEVEMENTS = [
  { code: 'first-game', name: 'Première aventure', description: 'Terminer une partie.' },
  { code: 'first-win', name: 'Première victoire', description: 'Gagner une partie.' },
  { code: 'archmage', name: 'Tueur d’Archimage', description: 'Vaincre le boss final.' },
  { code: 'flawless', name: 'Sans faute', description: `Répondre juste à toutes les questions d’une partie (${FLAWLESS_MIN_QUESTIONS} au moins).` },
  { code: 'race-champion', name: 'Champion de la course', description: 'Gagner une partie en mode Course.' },
  { code: 'lone-hero', name: 'Héros solitaire', description: 'Gagner une aventure en solo.' },
  { code: 'regular', name: 'Habitué', description: `Terminer ${REGULAR_GAMES} parties.` },
  { code: 'scholar', name: 'Érudit', description: `Donner ${SCHOLAR_CORRECT} bonnes réponses en tout.` },
] as const;
export type AchievementCode = (typeof ACHIEVEMENTS)[number]['code'];

/** Ce qu'un joueur a fait dans une partie. */
export interface MatchLine {
  mode: Mode;
  solo: boolean;
  won: boolean;
  bossKill: boolean;
  correct: number;
  /** Questions posées à son groupe. */
  answered: number;
}

/** Totaux d'un joueur sur toutes ses parties. */
export interface Totals {
  games: number;
  wins: number;
  xp: number;
  correct: number;
  answered: number;
}

/** Succès mérités par cette partie. `totals` compte déjà cette partie. Les succès déjà obtenus sont filtrés par l'appelant. */
export function unlockedBy(match: MatchLine, totals: Totals): AchievementCode[] {
  const codes: AchievementCode[] = ['first-game'];
  if (match.won) codes.push('first-win');
  if (match.bossKill) codes.push('archmage');
  if (match.answered >= FLAWLESS_MIN_QUESTIONS && match.correct === match.answered) codes.push('flawless');
  if (match.won && match.mode === 'race') codes.push('race-champion');
  if (match.won && match.solo) codes.push('lone-hero');
  if (totals.games >= REGULAR_GAMES) codes.push('regular');
  if (totals.correct >= SCHOLAR_CORRECT) codes.push('scholar');
  return codes;
}

// ---------- Niveau et statistiques ----------

/** Niveau atteint avec cette expérience (même règle que la barre d'XP du jeu). */
export function levelOf(xp: number): number {
  return 1 + Math.floor(xp / XP_PER_LEVEL);
}

/** Part de victoires, de 0 à 100 (arrondie), ou null sans partie. */
export function winRateOf({ games, wins }: Totals): number | null {
  return games ? Math.round((wins / games) * 100) : null;
}

export interface PlayerStats extends Totals {
  losses: number;
  winRate: number | null;
  /** Part de bonnes réponses, de 0 à 100, ou null sans question. */
  accuracy: number | null;
  level: number;
  /** Place dans le classement par XP, ou null sans partie. */
  rank: number | null;
}

export function statsOf(totals: Totals, rank: number | null): PlayerStats {
  return {
    ...totals,
    losses: totals.games - totals.wins,
    winRate: winRateOf(totals),
    accuracy: totals.answered ? Math.round((totals.correct / totals.answered) * 100) : null,
    level: levelOf(totals.xp),
    rank,
  };
}

// ---------- Classements ----------

export type LeaderboardKind = 'xp' | 'wins' | 'winRate';
/** Pour le classement au % de victoires : 1 victoire sur 1 partie ne doit pas suffire à être premier. */
export const WIN_RATE_MIN_GAMES = 5;
export const LEADERBOARD_SIZE = 20;

export const LEADERBOARDS: Record<LeaderboardKind, { name: string; column: string }> = {
  xp: { name: 'Expérience', column: 'XP' },
  wins: { name: 'Victoires', column: 'Victoires' },
  winRate: { name: '% de victoires', column: '% victoires' },
};

export function isLeaderboardKind(value: unknown): value is LeaderboardKind {
  return value === 'xp' || value === 'wins' || value === 'winRate';
}

/**
 * Classe les joueurs. Deux joueurs à égalité ont la même place (1, 2, 2, 4).
 * En cas d'égalité, on les départage pour l'ordre d'affichage seulement : plus d'XP, puis plus de parties.
 */
export function rankBy<T extends Totals>(kind: LeaderboardKind, players: T[]): (T & { rank: number; value: number })[] {
  const valueOf = (t: Totals) => (kind === 'xp' ? t.xp : kind === 'wins' ? t.wins : (winRateOf(t) ?? 0));
  const eligible = players.filter((p) => p.games > 0 && (kind !== 'winRate' || p.games >= WIN_RATE_MIN_GAMES));
  const sorted = eligible
    .map((p) => ({ ...p, value: valueOf(p), rank: 0 }))
    .sort((a, b) => b.value - a.value || b.xp - a.xp || b.games - a.games);
  sorted.forEach((p, i) => (p.rank = i > 0 && p.value === sorted[i - 1].value ? sorted[i - 1].rank : i + 1));
  return sorted;
}

// ---------- Réponses de l'API ----------

/** Une partie de l'historique, vue par le joueur. */
export interface MatchSummary {
  id: number;
  /** Date ISO (texte), à afficher dans le fuseau du joueur. */
  playedAt: string;
  mode: Mode;
  difficulty: Difficulty;
  solo: boolean;
  won: boolean;
  hero: HeroId;
  xp: number;
  correct: number;
  answered: number;
  durationMs: number;
  /** Pseudos des autres joueurs de son groupe, et du groupe adverse (mode course). */
  teammates: string[];
  opponents: string[];
}

export interface AchievementView {
  code: AchievementCode;
  unlockedAt: string;
}

/** GET /api/stats/me. Comme pour les comptes, un refus prévu répond 200 avec `ok: false`. */
export type StatsReply =
  | { ok: true; stats: PlayerStats; achievements: AchievementView[]; history: MatchSummary[] }
  | { ok: false; error: string };

export interface LeaderboardEntry {
  rank: number;
  userId: number;
  username: string;
  avatarUrl: string | null;
  avatarHero: HeroId;
  value: number;
  games: number;
  level: number;
}

export interface LeaderboardReply {
  kind: LeaderboardKind;
  entries: LeaderboardEntry[];
}

/** GET /api/stats/leaderboard?by=xp|wins|winRate : visible par tous ; seuls les comptes y apparaissent. */
export type LeaderboardAnswer = { ok: true; leaderboard: LeaderboardReply } | { ok: false; error: string };
