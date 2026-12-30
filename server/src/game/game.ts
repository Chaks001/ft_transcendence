// Une partie : un groupe (aventure) ou deux groupes qui font la course sur le même parcours, avec les mêmes questions.

import {
  GAME_LENGTHS,
  MONSTERS,
  PACK_CHANCE,
  TEAM_NAMES,
  monsterInfo,
  type GameLength,
  type GameResult,
  type GameView,
  type LobbyPlayer,
  type LobbySettings,
  type MonsterId,
  type PathStep,
  type TeamId,
} from '@quiz/shared';
import { QuestionDeck } from './questions';
import { pick, type Random } from './random';
import { Run } from './run';

/**
 * Tire le parcours : pour chaque décor, des petits monstres de ce décor (parfois en groupe, de plus en plus
 * souvent au fil de la partie), un ange à une place au hasard, puis les boss qui gardent le décor.
 */
export function makePath(length: GameLength, random: Random): PathStep[] {
  const legs = GAME_LENGTHS[length].legs;
  const fights = legs.reduce((n, leg) => n + leg.minions + leg.bosses.length, 0);
  const path: PathStep[] = [];
  let fight = 0;
  for (const { biome, minions, bosses } of legs) {
    const pool = (Object.keys(MONSTERS) as MonsterId[]).filter((id) => monsterInfo(id).rank === 'minion' && monsterInfo(id).biomes?.includes(biome));
    const leg: PathStep[] = [];
    let previous: MonsterId | null = null;
    for (let i = 0; i < minions; i++) {
      // Jamais deux fois le même monstre d'affilée.
      const monster: MonsterId = pick(pool.filter((id) => id !== previous), random);
      previous = monster;
      const progress = fight++ / Math.max(1, fights - 1);
      const packChance = PACK_CHANCE.start + (PACK_CHANCE.end - PACK_CHANCE.start) * progress;
      const count = monsterInfo(monster).pack && random() < packChance ? 2 + Math.floor(random() * 2) : 1;
      leg.push({ kind: 'monster', monster, rank: 'minion', count, biome });
    }
    for (const monster of bosses) {
      fight++;
      leg.push({ kind: 'monster', monster, rank: MONSTERS[monster].rank, count: 1, biome });
    }
    // Un ange par décor : après au moins un combat, avant les boss.
    leg.splice(1 + Math.floor(random() * minions), 0, { kind: 'angel', biome });
    path.push(...leg);
  }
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
    const path = makePath(settings.length, random);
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

  setConnected(playerId: string, connected: boolean, now: number) {
    this.runOf(playerId)?.setConnected(playerId, connected, now);
  }

  abandon(playerId: string, now: number) {
    this.runOf(playerId)?.remove(playerId, now);
    this.checkRace(now);
  }

  /** Fait avancer la partie. Renvoie vrai s'il y a du nouveau à envoyer aux joueurs. */
  tick(now: number): boolean {
    if (this.runs.length < 2) for (const run of this.runs) run.tick(now);
    else {
      // Course : les étapes des deux groupes se terminent dans l'ordre du temps, et l'arrivée est vérifiée après
      // chacune. Sinon, deux groupes qui battent l'Archimage dans le même tour de boucle (100 ms) gagnaient
      // tous les deux, et le premier groupe était toujours déclaré vainqueur.
      for (;;) {
        const due = this.runs.filter((run) => !run.done && now >= run.phaseEndsAt);
        if (due.length === 0) break;
        due.sort((a, b) => a.phaseEndsAt - b.phaseEndsAt)[0].advanceOnce(now);
        this.checkRace(now);
      }
    }
    this.checkRace(now);
    if (!this.result && this.runs.every((run) => run.done)) this.result = this.makeResult(now);
    return this.takeChanged();
  }

  /** Termine la partie tout de suite (tout le monde est parti) : le résultat est calculé sans attendre la fin de l'animation. */
  finishNow(now: number): GameResult {
    this.result ??= this.makeResult(now);
    return this.result;
  }

  /** Vrai si un groupe a changé depuis le dernier envoi (sans rien remettre à zéro). */
  get changed(): boolean {
    return this.runs.some((run) => run.changed);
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
      you: { id: playerId, vote: player.vote },
      teams: [own, ...this.runs.filter((run) => run !== own)].map((run) => run.view(now, run === own)),
    };
  }
}
