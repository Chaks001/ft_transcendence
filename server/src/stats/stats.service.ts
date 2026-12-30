// Statistiques des parties : enregistrement à la fin de chaque partie, succès, historique et classements.
// Les calculs (succès, rangs, niveau) sont dans shared/src/stats.ts ; ici, on lit et on écrit la base.

import { Injectable, Logger } from '@nestjs/common';
import {
  LEADERBOARD_SIZE,
  levelOf,
  rankBy,
  statsOf,
  unlockedBy,
  type AchievementCode,
  type Difficulty,
  type GameResult,
  type HeroId,
  type LeaderboardKind,
  type LeaderboardReply,
  type LobbySettings,
  type MatchSummary,
  type Mode,
  type StatsReply,
  type Totals,
} from '@quiz/shared';
import { avatarView } from '../accounts/avatars';
import { PrismaService } from '../prisma.service';

/** Une partie qui vient de finir, avec le compte de chaque joueur (null : invité). */
export interface FinishedMatch {
  result: GameResult;
  settings: LobbySettings;
  solo: boolean;
  /** Compte de chaque joueur, par identifiant de joueur dans la partie. */
  accounts: Map<string, number | null>;
}

const HISTORY_SIZE = 20;

/**
 * Une ligne par joueur de la partie, prête pour la table MatchPlayer.
 * - Partir avant la fin compte comme une défaite, même si le groupe gagne ensuite sans soi.
 * - bossKill : l'Archimage est vaincu seulement par une victoire « boss ». En course, un groupe arrivé devant
 *   lui gagne aussi si l'autre groupe tombe ou part, mais l'Archimage est encore vivant.
 * - Un même compte ouvert dans plusieurs onglets de la partie n'est compté qu'une fois (sa première ligne) :
 *   les autres lignes restent, comme celles d'un invité, pour que l'historique montre bien tous les joueurs.
 */
export function matchPlayers(result: GameResult, accounts: Map<string, number | null>) {
  const counted = new Set<number>();
  return result.players.map((p) => {
    const team = result.teams.find((t) => t.team === p.team);
    const won = !p.left && (team?.won ?? false);
    let userId = accounts.get(p.id) ?? null;
    if (userId !== null && counted.has(userId)) userId = null;
    if (userId !== null) counted.add(userId);
    return {
      userId,
      name: p.name,
      hero: p.hero,
      team: p.team,
      won,
      bossKill: won && team?.victory === 'boss',
      xp: p.xp,
      correct: p.correct,
      answered: p.answered,
    };
  });
}

@Injectable()
export class StatsService {
  private readonly logger = new Logger('Statistiques');

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Enregistre la partie et débloque les succès. Une erreur (base indisponible…) est notée dans les journaux,
   * mais ne remonte jamais : la partie des joueurs ne doit pas en souffrir.
   */
  async recordMatch(match: FinishedMatch): Promise<void> {
    try {
      await this.saveMatch(match);
    } catch (error) {
      this.logger.error('Partie non enregistrée', error instanceof Error ? error.stack : error);
    }
  }

  private async saveMatch({ result, settings, solo, accounts }: FinishedMatch) {
    const players = matchPlayers(result, accounts);
    // Une partie sans aucun compte ne sert à personne : on ne la garde pas.
    if (!players.some((p) => p.userId !== null)) return;

    await this.prisma.match.create({
      data: {
        mode: result.mode,
        difficulty: settings.difficulty,
        solo,
        winnerTeam: result.winner,
        durationMs: Math.round(result.durationMs),
        players: { create: players },
      },
    });

    for (const player of players) {
      if (player.userId === null) continue;
      const totals = (await this.totals([player.userId])).get(player.userId)!;
      const codes = unlockedBy({ mode: result.mode, solo, ...player }, totals);
      // skipDuplicates : un succès déjà obtenu n'est pas recréé.
      await this.prisma.achievement.createMany({ data: codes.map((code) => ({ userId: player.userId!, code })), skipDuplicates: true });
    }
  }

  /** Totaux par compte (tous les comptes ayant joué, ou seulement ceux de `userIds`). */
  async totals(userIds?: number[]): Promise<Map<number, Totals>> {
    const where = { userId: userIds ? { in: userIds } : { not: null } };
    const [all, wins] = await Promise.all([
      this.prisma.matchPlayer.groupBy({ by: ['userId'], where, _count: { _all: true }, _sum: { xp: true, correct: true, answered: true } }),
      this.prisma.matchPlayer.groupBy({ by: ['userId'], where: { ...where, won: true }, _count: { _all: true } }),
    ]);
    const winsOf = new Map(wins.map((w) => [w.userId, w._count._all]));
    const totals = new Map<number, Totals>();
    for (const row of all) {
      if (row.userId === null) continue;
      totals.set(row.userId, {
        games: row._count._all,
        wins: winsOf.get(row.userId) ?? 0,
        xp: row._sum.xp ?? 0,
        correct: row._sum.correct ?? 0,
        answered: row._sum.answered ?? 0,
      });
    }
    return totals;
  }

  /** Statistiques, succès et dernières parties d'un compte. */
  async statsOf(userId: number): Promise<StatsReply> {
    const all = await this.totals();
    const mine = all.get(userId) ?? { games: 0, wins: 0, xp: 0, correct: 0, answered: 0 };
    const rank = rankBy('xp', [...all].map(([id, t]) => ({ ...t, userId: id }))).find((r) => r.userId === userId)?.rank ?? null;

    const [achievements, lines] = await Promise.all([
      this.prisma.achievement.findMany({ where: { userId }, orderBy: { unlockedAt: 'asc' } }),
      this.prisma.matchPlayer.findMany({
        where: { userId },
        orderBy: { match: { playedAt: 'desc' } },
        take: HISTORY_SIZE,
        include: { match: { include: { players: { select: { id: true, name: true, team: true } } } } },
      }),
    ]);

    const history: MatchSummary[] = lines.map(({ match, ...line }) => ({
      id: match.id,
      playedAt: match.playedAt.toISOString(),
      mode: match.mode as Mode,
      difficulty: match.difficulty as Difficulty,
      solo: match.solo,
      won: line.won,
      hero: line.hero as HeroId,
      xp: line.xp,
      correct: line.correct,
      answered: line.answered,
      durationMs: match.durationMs,
      teammates: match.players.filter((p) => p.team === line.team && p.id !== line.id).map((p) => p.name),
      opponents: match.players.filter((p) => p.team !== line.team).map((p) => p.name),
    }));

    return {
      ok: true,
      stats: statsOf(mine, rank),
      achievements: achievements.map((a) => ({ code: a.code as AchievementCode, unlockedAt: a.unlockedAt.toISOString() })),
      history,
    };
  }

  /** Les meilleurs joueurs selon un classement. */
  async leaderboard(kind: LeaderboardKind): Promise<LeaderboardReply> {
    const all = await this.totals();
    const top = rankBy(kind, [...all].map(([userId, t]) => ({ ...t, userId }))).slice(0, LEADERBOARD_SIZE);
    const users = await this.prisma.user.findMany({
      where: { id: { in: top.map((t) => t.userId) } },
      select: { id: true, username: true, avatar: true, avatarHero: true },
    });
    const userOf = new Map(users.map((u) => [u.id, u]));
    return {
      kind,
      entries: top.flatMap((t) => {
        const user = userOf.get(t.userId);
        if (!user) return [];
        return [{
          rank: t.rank,
          userId: t.userId,
          username: user.username,
          ...avatarView(user),
          value: t.value,
          games: t.games,
          level: levelOf(t.xp),
        }];
      }),
    };
  }
}
