// Règles et réglages du jeu, communs au serveur et au client.

// ---------- Durées (ms) ----------

/** Marche du groupe jusqu'à la rencontre suivante. */
export const WALK_MS = 3_000;
/** Temps pour répondre à une question. */
export const QUESTION_MS = 20_000;
/** Votes dévoilés, bonne réponse, coup porté. */
export const REVEAL_MS = 4_500;
/** L'ange tire son cadeau (la lumière passe d'une option à l'autre), puis on le reçoit. */
export const ANGEL_MS = 3_000;
export const ANGEL_REVEAL_MS = 4_000;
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

/** Nombre de mauvaises réponses que retire le Mage. */
export const WIZARD_REMOVES = 2;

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
 * Le dé de l'ange peut rendre les pouvoirs déjà utilisés.
 * `used` : l'effet, montré à tout le groupe quand le pouvoir est lancé.
 */
export const HERO_POWERS: Record<HeroId, { name: string; description: string; used: string }> = {
  wizard: {
    name: 'Dissipation',
    description: `Retire ${WIZARD_REMOVES} mauvaises réponses. Impossible sur une question à deux choix.`,
    used: `${WIZARD_REMOVES} mauvaises réponses retirées.`,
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

// ---------- Longueur de partie et décors ----------

/** Les décors traversés, dans l'ordre : le but est toujours d'atteindre le château. */
export type BiomeId = 'forest' | 'desert' | 'castle';
export const BIOME_NAMES: Record<BiomeId, string> = { forest: 'La Forêt', desert: 'Le Désert', castle: 'Le Château' };

export type GameLength = 'short' | 'medium' | 'challenge';
/** Une partie : pour chaque décor, le nombre de petits monstres puis les boss qui le gardent. */
export const GAME_LENGTHS: Record<GameLength, { name: string; description: string; legs: { biome: BiomeId; minions: number; bosses: MonsterId[] }[] }> = {
  short: {
    name: 'Courte',
    description: '5 combats dans le château.',
    legs: [{ biome: 'castle', minions: 3, bosses: ['castleBoss', 'archimede'] }],
  },
  medium: {
    name: 'Moyenne',
    description: '10 combats : la forêt, puis le château.',
    legs: [
      { biome: 'forest', minions: 4, bosses: ['swampThing'] },
      { biome: 'castle', minions: 4, bosses: ['archimede'] },
    ],
  },
  challenge: {
    name: 'Challenge',
    description: '20 combats : forêt, désert, puis château. Pour les plus braves.',
    legs: [
      { biome: 'forest', minions: 5, bosses: ['swampThing'] },
      { biome: 'desert', minions: 5, bosses: ['worm'] },
      { biome: 'castle', minions: 6, bosses: ['archimede', 'xavierNiel'] },
    ],
  },
};

// ---------- Monstres ----------

export type MonsterRank = 'minion' | 'boss' | 'final';
export interface MonsterInfo {
  name: string;
  rank: MonsterRank;
  /** Personnage dessiné (client/src/game/art/characters.json), et sa taille par rapport à la normale. */
  sprite: string;
  size?: number;
  /** Décors où ce petit monstre se rencontre. */
  biomes?: BiomeId[];
  /** Peut venir en groupe (2 ou 3). */
  pack?: boolean;
  /** Halo coloré autour du monstre, pour qu'un monstre sombre se détache du décor. */
  glow?: number;
}

export const MONSTERS = {
  mushroom: { name: 'Champignon', rank: 'minion', sprite: 'mushroom', biomes: ['forest'], pack: true },
  goblin: { name: 'Gobelin', rank: 'minion', sprite: 'goblin', biomes: ['forest', 'desert'], pack: true },
  slime: { name: 'Gelée', rank: 'minion', sprite: 'slime', biomes: ['forest', 'castle'], pack: true },
  bat: { name: 'Chauve-souris', rank: 'minion', sprite: 'bat', biomes: ['forest', 'desert', 'castle'], pack: true },
  rat: { name: 'Rat géant', rank: 'minion', sprite: 'rat', biomes: ['desert', 'castle'], pack: true },
  eye: { name: 'Œil volant', rank: 'minion', sprite: 'eye', biomes: ['desert', 'castle'], pack: true },
  skeleton: { name: 'Squelette', rank: 'minion', sprite: 'skeleton', biomes: ['desert', 'castle'], pack: true },
  mimic: { name: 'Coffre piégé', rank: 'minion', sprite: 'mimic', biomes: ['castle'] },
  swampThing: { name: 'Le Bocal', rank: 'boss', sprite: 'swamp' },
  worm: { name: 'Ver de feu', rank: 'boss', sprite: 'worm' },
  castleBoss: { name: 'Roi déchu', rank: 'boss', sprite: 'king' },
  archimede: { name: 'Archimède', rank: 'final', sprite: 'owl', glow: 0x7fe6ff },
  xavierNiel: { name: 'Xavier Niel', rank: 'final', sprite: 'sorcerer', size: 1.25 },
} as const satisfies Record<string, MonsterInfo>;
export type MonsterId = keyof typeof MONSTERS;
/** Fiche d'un monstre (avec les champs facultatifs). */
export const monsterInfo = (id: MonsterId): MonsterInfo => MONSTERS[id];

/** Cœurs d'un monstre selon son rang (un groupe : 1 par monstre). */
export const MONSTER_HEARTS: Record<MonsterRank, number> = { minion: 1, boss: 3, final: 5 };

/** Chance qu'une étape de petit monstre soit un groupe : elle grandit au fil du parcours (de 10 % à 55 %). */
export const PACK_CHANCE = { start: 0.1, end: 0.55 };

/** Dégâts d'un coup selon l'accord du groupe (voir la règle dans run.ts). */
export const DAMAGE = { normal: 1, unanimous: 2, boss: 2 };

// ---------- Ange ----------

export type AngelGift = 'nothing' | 'heart' | 'heal' | 'powers';
/** Le dé à 4 faces de l'ange, qui se lance tout seul : ANGEL_DIE[0] est le cadeau de la face 1, etc. */
export const ANGEL_DIE: readonly AngelGift[] = ['nothing', 'heart', 'heal', 'powers'];
export const ANGEL_GIFTS: Record<AngelGift, { name: string; description: string }> = {
  nothing: { name: 'Rien du tout', description: "Pas de chance : l'ange repart sans rien donner" },
  heart: { name: 'Cœur bonus', description: '+1 cœur maximum, et un cœur rendu' },
  heal: { name: 'Soin complet', description: 'Tous les cœurs perdus sont rendus' },
  powers: { name: 'Pouvoirs retrouvés', description: 'Les pouvoirs déjà utilisés peuvent resservir' },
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
