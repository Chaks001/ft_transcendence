// Banque de questions (questions.json) et tirage des questions d'une partie.

import { CATEGORIES, DIFFICULTIES, MAX_CHOICES, TWO_CHOICE_PAIRS, type CategoryId, type Difficulty } from '@quiz/shared';
import rawQuestions from '../quiz/questions.json';
import { shuffle, type Random } from './random';

/** Une question telle qu'elle est écrite dans questions.json. */
interface QuestionEntry {
  category: CategoryId;
  difficulty: Difficulty;
  question: string;
  correct: string;
  /** 3 mauvaises réponses, ou 1 seule pour une question à deux choix (Vrai/Faux…). */
  wrong: string[];
  /** Image facultative, rangée dans client/public/assets/quiz/ (exemple : « beurk/wombat.webp »). */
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

const CATEGORY_IDS: readonly string[] = CATEGORIES.map((c) => c.id);
const DIFFICULTY_IDS: readonly string[] = DIFFICULTIES.map((d) => d.id);
const IMAGE_PATTERN = /^[a-z0-9-]+\/[a-z0-9-]+\.(webp|jpg|png)$/;

/** La paire de réponses permise qui contient ces deux réponses, dans le bon ordre (ou undefined). */
function twoChoicePair(answers: string[]): readonly string[] | undefined {
  return TWO_CHOICE_PAIRS.find((pair) => answers.every((a) => (pair as readonly string[]).includes(a)));
}

/** Vérifie le fichier au démarrage : une faute de frappe dans questions.json se voit tout de suite. */
function checkQuestions(entries: unknown): QuestionEntry[] {
  if (!Array.isArray(entries)) throw new Error('questions.json doit contenir un tableau.');
  entries.forEach((entry: Partial<QuestionEntry>, index) => {
    const where = `questions.json, question ${index + 1}`;
    if (!CATEGORY_IDS.includes(entry.category ?? '')) throw new Error(`${where} : catégorie inconnue « ${entry.category} ».`);
    if (!DIFFICULTY_IDS.includes(entry.difficulty ?? '')) throw new Error(`${where} : difficulté inconnue « ${entry.difficulty} ».`);
    if (typeof entry.question !== 'string' || typeof entry.correct !== 'string') throw new Error(`${where} : texte manquant.`);
    if (!Array.isArray(entry.wrong) || (entry.wrong.length !== 1 && entry.wrong.length !== MAX_CHOICES - 1))
      throw new Error(`${where} : il faut 1 ou ${MAX_CHOICES - 1} mauvaises réponses.`);
    const answers = [entry.correct, ...entry.wrong];
    if (new Set(answers).size !== answers.length) throw new Error(`${where} : deux réponses identiques.`);
    if (answers.length === 2 && !twoChoicePair(answers))
      throw new Error(`${where} : à deux choix, les réponses doivent être ${TWO_CHOICE_PAIRS.map((p) => `« ${p.join(' / ')} »`).join(' ou ')}.`);
    if (entry.image !== undefined && !IMAGE_PATTERN.test(entry.image))
      throw new Error(`${where} : image « ${entry.image} » invalide (attendu : dossier/nom.webp, en minuscules).`);
  });
  for (const id of CATEGORY_IDS)
    if (!entries.some((entry: QuestionEntry) => entry.category === id)) throw new Error(`questions.json : aucune question pour la catégorie « ${id} ».`);
  return entries as QuestionEntry[];
}

export const QUESTION_BANK = checkQuestions(rawQuestions);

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
    // Le salon garantit au moins un thème, et chaque thème a au moins une question (vérifié au démarrage).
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
