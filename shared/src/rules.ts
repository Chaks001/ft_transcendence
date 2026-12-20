// Règles et réglages du jeu, communs au serveur et au client.

// ---------- Durées (ms) ----------

/** Marche du groupe jusqu'à la rencontre suivante. */
export const WALK_MS = 3_000;
/** Temps pour répondre à une question. */
export const QUESTION_MS = 20_000;
/** Votes dévoilés, bonne réponse, coup porté. */
export const REVEAL_MS = 4_500;
/** Temps pour choisir le cadeau de l'ange, puis pour le recevoir. */
export const ANGEL_MS = 15_000;
export const ANGEL_REVEAL_MS = 3_000;
/** Victoire ou défaite affichée dans le couloir avant l'écran de fin. */
export const END_MS = 4_000;
/** Quand tout le monde a voté, la question se termine après ce court délai. */
export const ALL_VOTED_MS = 700;
/** Un joueur coupé en pleine partie garde sa place pendant ce temps. */
export const RECONNECT_GRACE_MS = 60_000;

// ---------- Groupe ----------

/** 4 joueurs au plus par groupe : un par héros (chaque héros a son pouvoir, et n'est pris qu'une fois). */
export const MAX_TEAM_SIZE = 4;
/** Cœurs du groupe au départ. */
export const TEAM_HEARTS = 5;

export const HEROES = ['knight', 'wizard', 'huntress', 'fighter'] as const;
export type HeroId = (typeof HEROES)[number];
/** Vrai si `value` est l'un des 4 héros (pour vérifier ce qu'envoie le navigateur). */
export function isHero(value: unknown): value is HeroId {
  return typeof value === 'string' && (HEROES as readonly string[]).includes(value);
}

/** Héros d'un compte qui n'en a pas choisi comme avatar : toujours le même pour un compte. */
export const defaultHero = (userId: number): HeroId => HEROES[userId % HEROES.length];

export const HERO_NAMES: Record<HeroId, string> = {
  knight: 'Chevalier',
  wizard: 'Mage',
  huntress: 'Chasseresse',
  fighter: 'Bretteur',
};

/**
 * Pouvoir de chaque héros : une seule fois par partie, pendant une question (avant le dévoilement).
 * `used` : l'effet, montré à tout le groupe quand le pouvoir est lancé.
 */
export const HERO_POWERS: Record<HeroId, { name: string; description: string; used: string }> = {
  wizard: {
    name: 'Dissipation',
    description: 'Retire 2 mauvaises réponses. Impossible sur une question à deux choix.',
    used: 'Deux mauvaises réponses retirées.',
  },
  knight: {
    name: 'Bouclier',
    description: "Si la réponse est fausse, aucun cœur n'est perdu.",
    used: 'Le bouclier est levé.',
  },
  huntress: {
    name: 'Flèche',
    description: 'Le monstre perd un cœur au dévoilement, que la réponse soit juste ou fausse.',
    used: 'Une flèche est encochée.',
  },
  fighter: {
    name: 'Feinte',
    description: 'Change de question, sans perdre de cœur.',
    used: 'Nouvelle question !',
  },
};
/** Nombre de mauvaises réponses que retire le Mage. */
export const WIZARD_REMOVES = 2;

export type TeamId = 0 | 1;
export const TEAM_NAMES: Record<TeamId, string> = { 0: 'Les Lions', 1: 'Les Dragons' };

export type Mode = 'coop' | 'race';
export const MODE_NAMES: Record<Mode, string> = { coop: 'Aventure', race: 'Course' };

// ---------- Questions ----------

/**
 * Catégories du quiz. Chacune a son fichier de questions : server/src/quiz/questions/<id>.json.
 * Une catégorie n'est ajoutée ici qu'une fois son fichier rempli.
 */
export const CATEGORIES = [
  { id: 'morts', name: 'Morts absurdes' },
  { id: 'scolaire', name: 'Scolaire' },
  { id: 'bouffe', name: 'Bouffe bizarre' },
  { id: 'inventions', name: 'Inventions' },
  { id: 'mots', name: 'Les mots et les phobies' },
  { id: 'beurk', name: 'Beurk !' },
  { id: 'interdit', name: 'Interdit là-bas' },
  { id: 'films', name: 'Films et séries' },
  { id: 'musique', name: 'Musique' },
] as const;
export type CategoryId = (typeof CATEGORIES)[number]['id'];

export const DIFFICULTIES = [
  { id: 'easy', name: 'Facile' },
  { id: 'normal', name: 'Normal' },
  { id: 'hard', name: 'Difficile' },
] as const;
export type Difficulty = (typeof DIFFICULTIES)[number]['id'];

/** Une question propose 4 réponses, ou 2 pour les questions à deux choix. */
export const MAX_CHOICES = 4;
/**
 * Les seules réponses permises pour une question à deux choix. Elles s'affichent toujours dans cet ordre
 * (« Vrai » puis « Faux »), sans mélange.
 */
export const TWO_CHOICE_PAIRS = [['Vrai', 'Faux']] as const;

// ---------- Monstres ----------

export type MonsterRank = 'minion' | 'boss' | 'final';
export interface MonsterInfo {
  name: string;
  rank: MonsterRank;
}

export const MONSTERS = {
  skeleton: { name: 'Squelette', rank: 'minion' },
  goblin: { name: 'Gobelin', rank: 'minion' },
  mushroom: { name: 'Champignon', rank: 'minion' },
  eye: { name: 'Œil volant', rank: 'minion' },
  bat: { name: 'Chauve-souris', rank: 'minion' },
  rat: { name: 'Rat géant', rank: 'minion' },
  slime: { name: 'Gelée', rank: 'minion' },
  mimic: { name: 'Coffre piégé', rank: 'minion' },
  worm: { name: 'Ver de feu', rank: 'boss' },
  sorcerer: { name: 'Sorcier noir', rank: 'boss' },
  king: { name: 'Roi déchu', rank: 'boss' },
  archmage: { name: "L'Archimage", rank: 'final' },
} as const satisfies Record<string, MonsterInfo>;
export type MonsterId = keyof typeof MONSTERS;

/** Bonnes réponses nécessaires pour vaincre un monstre, selon son rang. */
export const MONSTER_HEARTS: Record<MonsterRank, number> = { minion: 1, boss: 3, final: 5 };

/** Parcours : 3 petits monstres, un boss, le boss final. L'ange s'intercale au hasard. */
export const PATH_RANKS: MonsterRank[] = ['minion', 'minion', 'minion', 'boss', 'final'];
/** Places possibles de l'ange (avant la rencontre de ce numéro, en comptant à partir de 0). */
export const ANGEL_SLOTS = [2, 3, 4];

// ---------- Ange ----------

export type AngelGift = 'heart' | 'heal';
export const ANGEL_GIFTS: Record<AngelGift, { name: string; description: string }> = {
  heart: { name: 'Cœur bonus', description: '+1 cœur maximum, et un cœur rendu' },
  heal: { name: 'Soin complet', description: 'Tous les cœurs perdus sont rendus' },
};

// ---------- Expérience ----------

/** Bonne réponse personnelle. */
export const XP_CORRECT = 10;
/** Bonus pour qui avait raison contre la majorité. */
export const XP_AGAINST_MAJORITY = 15;
/** Monstre vaincu (pour tout le groupe), multiplié par ses cœurs. */
export const XP_PER_MONSTER_HEART = 10;
export const XP_VICTORY = 50;
export const XP_PER_LEVEL = 100;
