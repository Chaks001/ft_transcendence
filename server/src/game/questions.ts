// Banque de questions (un fichier par catégorie dans quiz/questions/) et tirage des questions d'une partie.

import { CATEGORIES, DIFFICULTIES, MAX_CHOICES, TWO_CHOICE_PAIRS, type CategoryId, type Difficulty } from '@quiz/shared';
import morts from '../quiz/questions/morts.json';
import scolaire from '../quiz/questions/scolaire.json';
import bouffe from '../quiz/questions/bouffe.json';
import inventions from '../quiz/questions/inventions.json';
import mots from '../quiz/questions/mots.json';
import beurk from '../quiz/questions/beurk.json';
import interdit from '../quiz/questions/interdit.json';
import films from '../quiz/questions/films.json';
import musique from '../quiz/questions/musique.json';
import { shuffle, type Random } from './random';

/** Fichier de questions de chaque catégorie (le compilateur refuse une catégorie sans fichier). */
const FILES: Record<CategoryId, unknown> = { morts, scolaire, bouffe, inventions, mots, beurk, interdit, films, musique };

/** Une question de la banque (dans son fichier, la catégorie n'est pas écrite : c'est le nom du fichier). */
interface QuestionEntry {
  category: CategoryId;
  difficulty: Difficulty;
  question: string;
  correct: string;
  /** 3 mauvaises réponses, ou 1 seule pour une question à deux choix (Vrai/Faux…). */
  wrong: string[];
  /** Image facultative, rangée dans client/public/assets/quiz/ (exemple : « beurk/wombat.jpg »). */
  image?: string;
}

/** Une question prête à être posée : réponses mélangées. */
export interface Question {
  category: CategoryId;
  difficulty: Difficulty;
  text: string;
  image?: string;
  choices: string[];
  correct: number;
}

const DIFFICULTY_IDS: readonly string[] = DIFFICULTIES.map((d) => d.id);
const IMAGE_PATTERN = /^[a-z0-9-]+\/[a-z0-9-]+\.(webp|jpg|png)$/;
/** Les seules clés permises dans une question : une clé mal écrite (« imgae ») serait sinon ignorée sans rien dire. */
const ENTRY_KEYS: readonly string[] = ['difficulty', 'question', 'correct', 'wrong', 'image'];
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

/** La paire de réponses permise qui contient ces deux réponses, dans le bon ordre (ou undefined). */
function twoChoicePair(answers: string[]): readonly string[] | undefined {
  return TWO_CHOICE_PAIRS.find((pair) => answers.every((a) => (pair as readonly string[]).includes(a)));
}

/** Vérifie un fichier au démarrage : une faute de frappe se voit tout de suite, avec le numéro de la question. */
function checkQuestions(category: CategoryId, entries: unknown): QuestionEntry[] {
  const file = `quiz/questions/${category}.json`;
  if (!Array.isArray(entries) || entries.length === 0) throw new Error(`${file} doit contenir un tableau de questions.`);
  return entries.map((raw: unknown, index) => {
    const where = `${file}, question ${index + 1}`;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error(`${where} : une question doit être un objet { … }.`);
    const unknownKey = Object.keys(raw).find((key) => !ENTRY_KEYS.includes(key));
    if (unknownKey) throw new Error(`${where} : clé inconnue « ${unknownKey} » (permises : ${ENTRY_KEYS.join(', ')}).`);
    const entry = raw as Partial<QuestionEntry>;
    if (!DIFFICULTY_IDS.includes(entry.difficulty ?? '')) throw new Error(`${where} : difficulté inconnue « ${entry.difficulty} ».`);
    if (!isText(entry.question) || !isText(entry.correct)) throw new Error(`${where} : texte manquant.`);
    if (!Array.isArray(entry.wrong) || (entry.wrong.length !== 1 && entry.wrong.length !== MAX_CHOICES - 1))
      throw new Error(`${where} : il faut 1 ou ${MAX_CHOICES - 1} mauvaises réponses.`);
    if (!entry.wrong.every(isText)) throw new Error(`${where} : une mauvaise réponse est vide ou n’est pas un texte.`);
    const answers = [entry.correct, ...entry.wrong];
    if (new Set(answers).size !== answers.length) throw new Error(`${where} : deux réponses identiques.`);
    if (answers.length === 2 && !twoChoicePair(answers))
      throw new Error(`${where} : à deux choix, les réponses doivent être ${TWO_CHOICE_PAIRS.map((p) => `« ${p.join(' / ')} »`).join(' ou ')}.`);
    if (entry.image !== undefined && !IMAGE_PATTERN.test(entry.image))
      throw new Error(`${where} : image « ${entry.image} » invalide (attendu : dossier/nom.webp, en minuscules).`);
    return { ...entry, category } as QuestionEntry;
  });
}

export const QUESTION_BANK = CATEGORIES.flatMap(({ id }) => checkQuestions(id, FILES[id]));

/** Réponses dans l'ordre d'affichage : mélangées, sauf à deux choix (toujours « Vrai » puis « Faux »). */
function orderChoices(entry: QuestionEntry, random: Random): string[] {
  const answers = [entry.correct, ...entry.wrong];
  return answers.length === 2 ? [...twoChoicePair(answers)!] : shuffle(answers, random);
}

const DIFFICULTY_ORDER: Record<Difficulty, Difficulty[]> = {
  easy: ['easy', 'normal', 'hard'],
  normal: ['normal', 'easy', 'hard'],
  hard: ['hard', 'normal', 'easy'],
};

/**
 * Pioche de questions d'une partie : celles des catégories choisies, de la difficulté choisie d'abord, puis des
 * difficultés voisines quand il n'en reste plus. Si toute la pioche est épuisée, elle est remélangée.
 */
export class QuestionDeck {
  private readonly order: QuestionEntry[];
  /** Taille de la pioche (un tour complet). */
  private readonly firstRound: number;
  /** Questions déjà tirées, réponses mélangées une fois pour toutes. */
  private readonly drawn: Question[] = [];

  constructor(
    categories: CategoryId[],
    difficulty: Difficulty,
    private readonly random: Random,
  ) {
    // Le salon garantit au moins un thème, et chaque thème a au moins une question (fichier non vide).
    const pool = QUESTION_BANK.filter((q) => categories.includes(q.category));
    this.order = DIFFICULTY_ORDER[difficulty].flatMap((level) => shuffle(pool.filter((q) => q.difficulty === level), random));
    this.firstRound = this.order.length;
  }

  /** La question numéro `index` de la partie (les deux groupes d'une course reçoivent les mêmes). */
  get(index: number): Question {
    while (this.drawn.length <= index) {
      const n = this.drawn.length;
      // Pioche épuisée : on repart sur un nouveau tour, mélangé.
      if (n === this.order.length) this.order.push(...shuffle(this.order.slice(0, this.firstRound), this.random));
      const entry = this.order[n];
      const choices = orderChoices(entry, this.random);
      this.drawn.push({
        category: entry.category,
        difficulty: entry.difficulty,
        text: entry.question,
        image: entry.image,
        choices,
        correct: choices.indexOf(entry.correct),
      });
    }
    return this.drawn[index];
  }
}
