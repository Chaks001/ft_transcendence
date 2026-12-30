// Le parcours d'un groupe : marche, questions, votes, coups, ange, victoire ou défaite.
// Tout avance avec `tick(now)` : pas de minuteur caché, les tests peuvent faire passer le temps à la main.

import {
  ALL_VOTED_MS,
  ANGEL_DIE,
  ANGEL_MS,
  ANGEL_REVEAL_MS,
  DAMAGE,
  END_MS,
  MONSTERS,
  MONSTER_HEARTS,
  QUESTION_MS,
  REVEAL_MS,
  TEAM_HEARTS,
  TEAM_NAMES,
  WALK_MS,
  WIZARD_REMOVES,
  XP_AGAINST_MAJORITY,
  XP_CORRECT,
  XP_PER_MONSTER_HEART,
  XP_VICTORY,
  type AngelGift,
  type HeroId,
  type MonsterId,
  type PathStep,
  type Phase,
  type RevealView,
  type TeamId,
  type TeamView,
  type Victory,
} from '@quiz/shared';
import type { Question, QuestionDeck } from './questions';
import { pick, shuffle, type Random } from './random';

interface RunPlayer {
  id: string;
  name: string;
  hero: HeroId;
  connected: boolean;
  xp: number;
  correct: number;
  answered: number;
  vote: number | null;
  /** A déjà lancé le pouvoir de son héros. */
  powerUsed: boolean;
}

const PHASE_MS: Record<Phase, number> = {
  walk: WALK_MS,
  question: QUESTION_MS,
  reveal: REVEAL_MS,
  angel: ANGEL_MS,
  angelReveal: ANGEL_REVEAL_MS,
  won: END_MS,
  lost: END_MS,
};

/**
 * Réponse retenue par le groupe : celle qui a le plus de voix, à condition d'être seule en tête.
 * Renvoie null en cas d'égalité ou si personne n'a voté.
 */
export function majority<T>(votes: (T | null)[]): T | null {
  const counts = new Map<T, number>();
  for (const vote of votes) if (vote !== null) counts.set(vote, (counts.get(vote) ?? 0) + 1);
  let best: T | null = null;
  let bestCount = 0;
  let tie = false;
  for (const [choice, count] of counts) {
    if (count > bestCount) [best, bestCount, tie] = [choice, count, false];
    else if (count === bestCount) tie = true;
  }
  return tie ? null : best;
}

/**
 * Parade : égalité en tête, et la bonne réponse fait partie des réponses à égalité.
 * À deux, un juste et un faux font une parade : personne ne prend de coup.
 */
export function parried(votes: (number | null)[], correct: number): boolean {
  const count = (choice: number) => votes.filter((v) => v === choice).length;
  const right = count(correct);
  return right > 0 && majority(votes) === null && votes.every((v) => v === null || count(v) <= right);
}

export class Run {
  readonly players = new Map<string, RunPlayer>();
  /** Joueurs partis en cours de route : ils restent dans le résultat (avec une défaite), mais ne votent plus. */
  readonly left: RunPlayer[] = [];
  hearts = TEAM_HEARTS;
  maxHearts = TEAM_HEARTS;
  step = 0;
  phase: Phase = 'walk';
  /** Comment le groupe a gagné (null tant qu'il n'a pas gagné). */
  victory: Victory | null = null;
  private phaseStart: number;
  private phaseEnd: number;
  private beat = 0;
  monster: { id: MonsterId; count: number; hearts: number; maxHearts: number } | null = null;
  private question: Question | null = null;
  private questionNumber = 0;
  /** Pouvoirs lancés pour la question en cours : réponses retirées par le Mage, bouclier, flèche. */
  private removed: number[] = [];
  private shield = false;
  private arrow = false;
  private reveal: RevealView | null = null;
  private angelGift: AngelGift | null = null;
  correctAnswers = 0;
  /** Vrai une fois la victoire ou la défaite affichée : la partie de ce groupe est finie. */
  done = false;
  /** Vrai à chaque changement à envoyer aux joueurs (remis à faux par qui l'envoie). */
  changed = true;

  constructor(
    readonly team: TeamId,
    players: { id: string; name: string; hero: HeroId; connected: boolean }[],
    readonly path: PathStep[],
    private readonly deck: QuestionDeck,
    now: number,
    private readonly random: Random = Math.random,
  ) {
    for (const p of players)
      this.players.set(p.id, { ...p, xp: 0, correct: 0, answered: 0, vote: null, powerUsed: false });
    this.phaseStart = this.phaseEnd = now;
    this.enterStep(now);
  }

  /** Heure de fin prévue de l'étape en cours. */
  get phaseEndsAt(): number {
    return this.phaseEnd;
  }

  get finished(): boolean {
    return this.phase === 'won' || this.phase === 'lost';
  }

  // ---------- Actions des joueurs ----------

  /** Vote pour une réponse. Renvoie un message d'erreur, ou null. */
  vote(playerId: string, choice: number, now: number): string | null {
    const player = this.players.get(playerId);
    if (!player) return "Vous n'êtes pas dans ce groupe.";
    // Le temps compte, pas seulement la phase : elle ne change qu'au tour de boucle suivant (jusqu'à 100 ms plus tard).
    if (this.phase !== 'question' || now >= this.phaseEnd) return 'Trop tard pour voter.';
    if (!Number.isInteger(choice) || choice < 0 || choice >= this.question!.choices.length) return 'Réponse invalide.';
    if (this.removed.includes(choice)) return 'Le Mage a retiré cette réponse.';
    if (player.vote === choice) return null; // Même vote : rien ne change, rien à renvoyer.
    player.vote = choice;
    this.changed = true;
    this.endEarlyIfAllVoted(now);
    return null;
  }

  /** Lance le pouvoir du héros du joueur. Renvoie un message d'erreur, ou null. */
  power(playerId: string, now: number): string | null {
    const player = this.players.get(playerId);
    if (!player) return "Vous n'êtes pas dans ce groupe.";
    if (player.powerUsed) return 'Vous avez déjà utilisé votre pouvoir.';
    if (this.phase !== 'question') return 'Le pouvoir se lance pendant une question.';
    // Sinon une Feinte lancée juste après la fin du temps relançait 20 s de question.
    if (now >= this.phaseEnd) return 'Trop tard : le temps est écoulé.';
    const question = this.question!;
    switch (player.hero) {
      case 'wizard': {
        if (question.choices.length < 4) return 'Le sort ne marche pas sur une question à deux choix.';
        const wrong = question.choices.map((_, i) => i).filter((i) => i !== question.correct);
        this.removed = shuffle(wrong, this.random).slice(0, WIZARD_REMOVES);
        // Les votes pour une réponse retirée sont effacés : ces joueurs revotent.
        for (const p of this.players.values()) if (p.vote !== null && this.removed.includes(p.vote)) p.vote = null;
        // Si tout le monde avait voté, la question allait se finir : on rend le temps prévu au départ.
        this.phaseEnd = this.phaseStart + QUESTION_MS;
        this.endEarlyIfAllVoted(now);
        break;
      }
      case 'knight':
        this.shield = true;
        break;
      case 'huntress':
        this.arrow = true;
        break;
      case 'fighter':
        // Nouvelle question, chrono relancé, votes effacés. Le bouclier et la flèche restent prêts.
        this.askQuestion(now);
        break;
    }
    player.powerUsed = true;
    this.changed = true;
    return null;
  }

  setConnected(playerId: string, connected: boolean, now: number) {
    const player = this.players.get(playerId);
    if (!player) return;
    player.connected = connected;
    this.changed = true;
    // Les joueurs encore là ont peut-être tous voté : inutile d'attendre l'absent.
    this.endEarlyIfAllVoted(now);
  }

  /** Un joueur quitte la partie pour de bon. Un groupe vide a perdu. */
  remove(playerId: string, now: number) {
    const player = this.players.get(playerId);
    // Partie déjà gagnée ou perdue (animation de fin) : son résultat est acquis, il le garde.
    if (!player || this.finished) return;
    this.players.delete(playerId);
    this.left.push(player);
    this.changed = true;
    if (this.players.size === 0) this.setPhase('lost', now);
    else this.endEarlyIfAllVoted(now);
  }

  /** Fin forcée en course : l'autre groupe a gagné (`victory` null), ou il est tombé ou parti (victoire pour celui-ci). */
  forceEnd(victory: Victory | null, now: number) {
    if (this.finished) return;
    if (victory) this.win(now, victory);
    else this.setPhase('lost', now);
  }

  /** A voté pour la question en cours. */
  private hasVoted(p: RunPlayer): boolean {
    return this.phase === 'question' && p.vote !== null;
  }

  private endEarlyIfAllVoted(now: number) {
    const present = [...this.players.values()].filter((p) => p.connected);
    if (present.length > 0 && present.every((p) => this.hasVoted(p))) this.phaseEnd = Math.min(this.phaseEnd, now + ALL_VOTED_MS);
  }

  private win(now: number, victory: Victory = 'boss') {
    this.victory = victory;
    for (const p of this.players.values()) p.xp += XP_VICTORY;
    this.setPhase('won', now);
  }

  // ---------- Temps ----------

  tick(now: number) {
    // Une boucle : un long retard (serveur en pause) peut faire passer plusieurs étapes d'un coup.
    while (this.advanceOnce(now));
  }

  /** Termine l'étape en cours si son heure est passée. Renvoie vrai si c'est fait. */
  advanceOnce(now: number): boolean {
    if (this.done || now < this.phaseEnd) return false;
    this.endPhase(now);
    return true;
  }

  private setPhase(phase: Phase, now: number) {
    this.phase = phase;
    this.phaseStart = now;
    this.phaseEnd = now + PHASE_MS[phase];
    this.beat++;
    this.changed = true;
  }

  private endPhase(now: number) {
    // L'étape suivante commence à la fin prévue de celle-ci, pour que les durées ne dérivent pas.
    const at = Math.min(now, this.phaseEnd);
    switch (this.phase) {
      case 'walk':
        if (this.path[this.step].kind === 'angel') {
          // Une chance sur quatre pour chaque cadeau. Tiré maintenant, il n'agit qu'à la fin de l'animation.
          this.angelGift = pick(ANGEL_DIE, this.random);
          this.setPhase('angel', at);
        } else this.askQuestion(at);
        break;
      case 'question':
        this.resolveQuestion(at);
        break;
      case 'reveal':
        if (this.hearts <= 0) this.setPhase('lost', at);
        else if (this.monster && this.monster.hearts > 0) this.askQuestion(at);
        else if (this.step === this.path.length - 1) this.win(at);
        else this.nextStep(at);
        break;
      case 'angel':
        this.receiveAngelGift(at);
        break;
      case 'angelReveal':
        this.nextStep(at);
        break;
      case 'won':
      case 'lost':
        this.done = true;
        this.changed = true;
        break;
    }
  }

  private nextStep(now: number) {
    this.step++;
    this.enterStep(now);
  }

  private enterStep(now: number) {
    const step = this.path[this.step];
    this.question = null;
    this.reveal = null;
    // Un bouclier ou une flèche se lance pour une question : ils ne passent pas au monstre suivant.
    this.shield = false;
    this.arrow = false;
    if (step.kind === 'monster') {
      const maxHearts = MONSTER_HEARTS[step.rank] * step.count;
      this.monster = { id: step.monster, count: step.count, hearts: maxHearts, maxHearts };
    } else this.monster = null;
    this.setPhase('walk', now);
  }

  private askQuestion(now: number) {
    this.question = this.deck.get(this.questionNumber++);
    this.reveal = null;
    this.removed = [];
    for (const p of this.players.values()) p.vote = null;
    this.setPhase('question', now);
  }

  /**
   * Règle des dégâts. Le groupe a juste (majorité) : 1 coup, 2 si tout le monde avait juste.
   * Le groupe a faux (ou égalité sans la bonne réponse) : 1 coup, 2 si personne n'avait juste ; un boss frappe toujours 2.
   * Égalité avec la bonne réponse : parade, aucun coup (voir parried).
   * Seul, on compte comme une majorité : jamais de coup double.
   */
  private damage(outcome: 'hit' | 'hurt', right: number, present: number): number {
    const together = present >= 2;
    if (outcome === 'hit') return together && right === present ? DAMAGE.unanimous : DAMAGE.normal;
    if (MONSTERS[this.monster!.id].rank !== 'minion') return DAMAGE.boss;
    return together && right === 0 ? DAMAGE.unanimous : DAMAGE.normal;
  }

  private resolveQuestion(now: number) {
    const question = this.question!;
    const monster = this.monster!;
    const players = [...this.players.values()];
    const votes = players.map((p) => p.vote);
    const teamAnswer = majority(votes);
    const outcome = teamAnswer === question.correct ? 'hit' : parried(votes, question.correct) ? 'parry' : 'hurt';
    // Un joueur coupé ne compte pas pour savoir si « tout le groupe » était d'accord.
    const present = players.filter((p) => p.connected);
    const damage = outcome === 'parry' ? 0 : this.damage(outcome, present.filter((p) => p.vote === question.correct).length, present.length);

    for (const p of players) {
      if (p.vote === null) continue;
      p.answered++;
      if (p.vote !== question.correct) continue;
      p.correct++;
      p.xp += XP_CORRECT + (outcome === 'hurt' ? XP_AGAINST_MAJORITY : 0);
    }

    // Coups reçus par le monstre : ceux de la bonne réponse (1, ou 2 si tout le groupe avait juste), plus la flèche de la Chasseresse.
    const blows = (outcome === 'hit' ? damage : 0) + (this.arrow ? 1 : 0);
    if (outcome === 'hit') this.correctAnswers++;
    // Le bouclier du Chevalier évite toute perte de cœur, même un coup double ou un coup de boss.
    else if (outcome === 'hurt' && !this.shield) this.hearts = Math.max(0, this.hearts - damage);
    monster.hearts = Math.max(0, monster.hearts - blows);
    const killed = blows > 0 && monster.hearts === 0;
    if (killed) for (const p of players) p.xp += XP_PER_MONSTER_HEART * monster.maxHearts;
    this.reveal = {
      correct: question.correct,
      teamAnswer,
      outcome,
      damage,
      killed,
      shield: this.shield,
      arrow: this.arrow,
      votes: Object.fromEntries(players.map((p) => [p.id, p.vote])),
    };
    // Bouclier et flèche ne servent qu'une fois.
    this.shield = false;
    this.arrow = false;
    this.setPhase('reveal', now);
  }

  /** Fin du tirage de l'ange : son cadeau agit. */
  private receiveAngelGift(now: number) {
    switch (this.angelGift) {
      case 'nothing':
        break;
      case 'heart':
        this.maxHearts++;
        this.hearts++;
        break;
      case 'heal':
        this.hearts = this.maxHearts;
        break;
      case 'powers':
        for (const p of this.players.values()) p.powerUsed = false;
        break;
    }
    this.setPhase('angelReveal', now);
  }

  // ---------- Ce que voient les joueurs ----------

  /** `own` : le joueur fait partie de ce groupe (il voit la question et les votes). */
  view(now: number, own: boolean): TeamView {
    const { question, reveal, monster } = this;
    return {
      team: this.team,
      name: TEAM_NAMES[this.team],
      players: [...this.players.values()].map((p) => ({
        id: p.id,
        name: p.name,
        hero: p.hero,
        connected: p.connected,
        voted: this.hasVoted(p),
        xp: p.xp,
        powerUsed: p.powerUsed,
      })),
      hearts: this.hearts,
      maxHearts: this.maxHearts,
      path: this.path,
      step: this.step,
      phase: this.phase,
      victory: this.victory,
      phaseRemainingMs: Math.max(0, this.phaseEnd - now),
      phaseDurationMs: this.phaseEnd - this.phaseStart,
      beat: this.beat,
      monster: monster && {
        id: monster.id,
        name: MONSTERS[monster.id].name,
        rank: MONSTERS[monster.id].rank,
        count: monster.count,
        hearts: monster.hearts,
        maxHearts: monster.maxHearts,
      },
      question:
        own && question && (this.phase === 'question' || this.phase === 'reveal')
          ? {
              number: this.questionNumber,
              category: question.category,
              difficulty: question.difficulty,
              text: question.text,
              image: question.image,
              choices: question.choices,
              removed: this.removed,
              shield: this.shield,
              arrow: this.arrow,
            }
          : null,
      reveal: reveal && this.phase === 'reveal' ? (own ? reveal : { ...reveal, correct: -1, teamAnswer: null, votes: {} }) : null,
      angelGift: this.phase === 'angel' || this.phase === 'angelReveal' ? this.angelGift : null,
      correctAnswers: this.correctAnswers,
    };
  }
}
