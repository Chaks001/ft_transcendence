// Routes /api/stats : statistiques du joueur connecté, et classements (visibles par tous, même les invités).

import { Controller, Get, Query, Req } from '@nestjs/common';
import { isLeaderboardKind, type LeaderboardReply, type StatsReply } from '@quiz/shared';
import type { Request } from 'express';
import { AccountsService } from '../accounts/accounts.service';
import { readCookie, SESSION_COOKIE } from '../accounts/cookies';
import { StatsService } from './stats.service';

@Controller('stats')
export class StatsController {
  constructor(
    private readonly stats: StatsService,
    private readonly accounts: AccountsService,
  ) {}

  /** GET /api/stats/me : statistiques, succès et 20 dernières parties. */
  @Get('me')
  async me(@Req() req: Request): Promise<StatsReply> {
    const user = await this.accounts.userOfSession(readCookie(req, SESSION_COOKIE));
    if (!user) return { ok: false, error: 'Connectez-vous pour voir vos statistiques.' };
    return this.stats.statsOf(user.id);
  }

  /** GET /api/stats/leaderboard?by=xp|wins|winRate (xp si absent ou inconnu). */
  @Get('leaderboard')
  leaderboard(@Query('by') by: unknown): Promise<LeaderboardReply> {
    return this.stats.leaderboard(isLeaderboardKind(by) ? by : 'xp');
  }
}
