// Banque de questions (questions.json) et tirage des questions d'une partie.

import { CATEGORIES, CHOICES_PER_QUESTION, DIFFICULTIES, type CategoryId, type Difficulty } from '@quiz/shared';
import rawQuestions from '../quiz/questions.json';
import { shuffle, type Random } from './random';

/** Une question telle qu'elle est écrite dans questions.json. */
export interface QuestionEntry {
  category: CategoryId;
  difficulty: Difficulty;
  question: string;
  correct: string;
  wrong: string[];
}

/** Une question prête à être posée : réponses mélangées. */
export interface Question {
  category: CategoryId;
  difficulty: Difficulty;
  text: string;
  choices: string[];
  correct: number;
}

const CATEGORY_IDS: readonly string[] = CATEGORIES.map((c) => c.id);
const DIFFICULTY_IDS: readonly string[] = DIFFICULTIES.map((d) => d.id);

/** Vérifie le fichier au démarrage : une faute de frappe dans questions.json se voit tout de suite. */
export function checkQuestions(entries: unknown): QuestionEntry[] {
  if (!Array.isArray(entries)) throw new Error('questions.json doit contenir un tableau.');
  entries.forEach((entry: Partial<QuestionEntry>, index) => {
    const where = `questions.json, question ${index + 1}`;
    if (!CATEGORY_IDS.includes(entry.category ?? '')) throw new Error(`${where} : catégorie inconnue « ${entry.category} ».`);
    if (!DIFFICULTY_IDS.includes(entry.difficulty ?? '')) throw new Error(`${where} : difficulté inconnue « ${entry.difficulty} ».`);
    if (typeof entry.question !== 'string' || typeof entry.correct !== 'string') throw new Error(`${where} : texte manquant.`);
    if (!Array.isArray(entry.wrong) || entry.wrong.length !== CHOICES_PER_QUESTION - 1)
      throw new Error(`${where} : il faut exactement ${CHOICES_PER_QUESTION - 1} mauvaises réponses.`);
    if (new Set([entry.correct, ...entry.wrong]).size !== CHOICES_PER_QUESTION) throw new Error(`${where} : deux réponses identiques.`);
  });
  return entries as QuestionEntry[];
}

export const QUESTION_BANK = checkQuestions(rawQuestions);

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
  /** Questions déjà tirées, réponses mélangées une fois pour toutes. */
  private readonly drawn: Question[] = [];

  constructor(
    categories: CategoryId[],
    difficulty: Difficulty,
    private readonly random: Random,
    bank: QuestionEntry[] = QUESTION_BANK,
  ) {
    const chosen = bank.filter((q) => categories.includes(q.category));
    const pool = chosen.length > 0 ? chosen : bank;
    this.order = DIFFICULTY_ORDER[difficulty].flatMap((level) => shuffle(pool.filter((q) => q.difficulty === level), random));
    this.firstRound = this.order.length;
  }

  /** Taille de la pioche (un tour complet). */
  private readonly firstRound: number;

  /** La question numéro `index` de la partie (les deux groupes d'une course reçoivent les mêmes). */
  get(index: number): Question {
    while (this.drawn.length <= index) {
      const n = this.drawn.length;
      // Pioche épuisée : on repart sur un nouveau tour, mélangé.
      if (n === this.order.length) this.order.push(...shuffle(this.order.slice(0, this.firstRound), this.random));
      const entry = this.order[n];
      const choices = shuffle([entry.correct, ...entry.wrong], this.random);
      this.drawn.push({ category: entry.category, difficulty: entry.difficulty, text: entry.question, choices, correct: choices.indexOf(entry.correct) });
    }
    return this.drawn[index];
  }
}
