// Une partie : un groupe (aventure) ou deux groupes qui font la course sur le même parcours, avec les mêmes questions.

import {
  ANGEL_SLOTS,
  MONSTERS,
  PATH_RANKS,
  TEAM_NAMES,
  type AngelGift,
  type GameResult,
  type GameView,
  type LobbyPlayer,
  type LobbySettings,
  type MonsterId,
  type PathStep,
  type TeamId,
} from '@quiz/shared';
import { QuestionDeck } from './questions';
import { pick, shuffle, type Random } from './random';
import { Run } from './run';

/** Tire le parcours : monstres au hasard selon leur rang (sans doublon), ange à une place au hasard. */
export function makePath(random: Random): PathStep[] {
  const byRank = (rank: string) => shuffle((Object.keys(MONSTERS) as MonsterId[]).filter((id) => MONSTERS[id].rank === rank), random);
  const pools = { minion: byRank('minion'), boss: byRank('boss'), final: byRank('final') };
  const path: PathStep[] = PATH_RANKS.map((rank) => ({ kind: 'monster', monster: pools[rank].pop()!, rank }));
  path.splice(pick(ANGEL_SLOTS, random), 0, { kind: 'angel' });
  return path;
}

export class Game {
  readonly runs: Run[];
  result: GameResult | null = null;
  private readonly startedAt: number;

  constructor(
    private readonly settings: LobbySettings,
    players: LobbyPlayer[],
    now: number,
    random: Random = Math.random,
  ) {
    this.startedAt = now;
    const path = makePath(random);
    const deck = new QuestionDeck(settings.categories, settings.difficulty, random);
    const teams: TeamId[] = settings.mode === 'race' ? [0, 1] : [0];
    this.runs = teams.map(
      (team) =>
        new Run(
          team,
          players.filter((p) => settings.mode === 'coop' || p.team === team),
          path,
          deck,
          now,
          random,
        ),
    );
  }

  private runOf(playerId: string): Run | undefined {
    return this.runs.find((run) => run.players.has(playerId));
  }

  vote(playerId: string, choice: number, now: number): string | null {
    const run = this.runOf(playerId);
    return run ? run.vote(playerId, choice, now) : "Vous n'êtes pas dans cette partie.";
  }

  power(playerId: string, now: number): string | null {
    const run = this.runOf(playerId);
    return run ? run.power(playerId, now) : "Vous n'êtes pas dans cette partie.";
  }

  angelVote(playerId: string, gift: AngelGift, now: number): string | null {
    const run = this.runOf(playerId);
    return run ? run.angelVote(playerId, gift, now) : "Vous n'êtes pas dans cette partie.";
  }

  setConnected(playerId: string, connected: boolean, now: number) {
    this.runOf(playerId)?.setConnected(playerId, connected, now);
  }

  abandon(playerId: string, now: number) {
    this.runOf(playerId)?.remove(playerId, now);
    this.checkRace(now);
  }

  /** Fait avancer la partie. Renvoie vrai s'il y a du nouveau à envoyer aux joueurs. */
  tick(now: number): boolean {
    for (const run of this.runs) run.tick(now);
    this.checkRace(now);
    if (!this.result && this.runs.every((run) => run.done)) this.result = this.makeResult(now);
    return this.takeChanged();
  }

  /** Termine la partie tout de suite (tout le monde est parti) : le résultat est calculé sans attendre la fin de l'animation. */
  finishNow(now: number): GameResult {
    this.result ??= this.makeResult(now);
    return this.result;
  }

  /** Vrai si un groupe a changé depuis le dernier envoi ; à appeler à chaque envoi aux joueurs. */
  takeChanged(): boolean {
    const changed = this.runs.some((run) => run.changed);
    for (const run of this.runs) run.changed = false;
    return changed;
  }

  /** Course : dès qu'un groupe gagne ou perd, l'autre groupe perd ou gagne. */
  private checkRace(now: number) {
    if (this.runs.length < 2) return;
    const ended = this.runs.find((run) => run.finished);
    if (!ended) return;
    // L'adversaire a perdu : est-il tombé (plus de cœurs) ou parti (plus aucun joueur) ?
    const victory = ended.phase === 'won' ? null : ended.players.size === 0 ? 'rivalLeft' : 'rivalFell';
    for (const other of this.runs) if (other !== ended) other.forceEnd(victory, now);
  }

  private makeResult(now: number): GameResult {
    const winnerRun = this.runs.find((run) => run.phase === 'won');
    return {
      mode: this.settings.mode,
      winner: winnerRun ? winnerRun.team : null,
      teams: this.runs.map((run) => ({
        team: run.team,
        name: TEAM_NAMES[run.team],
        won: run.phase === 'won',
        victory: run.victory,
        step: run.step,
        pathLength: run.path.length,
      })),
      players: this.runs.flatMap((run) => [
        ...[...run.players.values()].map((p) => ({ id: p.id, name: p.name, hero: p.hero, team: run.team, xp: p.xp, correct: p.correct, answered: p.answered, left: false })),
        ...run.left.map((p) => ({ id: p.id, name: p.name, hero: p.hero, team: run.team, xp: p.xp, correct: p.correct, answered: p.answered, left: true })),
      ]),
      durationMs: now - this.startedAt,
    };
  }

  viewFor(playerId: string, now: number): GameView | null {
    const own = this.runOf(playerId);
    if (!own) return null;
    const player = own.players.get(playerId)!;
    return {
      mode: this.settings.mode,
      you: { id: playerId, vote: player.vote, angelVote: player.angelVote },
      teams: [own, ...this.runs.filter((run) => run !== own)].map((run) => run.view(now, run === own)),
    };
  }
}
