// Statistiques et classements : appels à l'API /api/stats.

import type { LeaderboardKind, LeaderboardReply, StatsReply } from '@quiz/shared';

const FAILED = 'Impossible de charger les statistiques. Réessayez dans un moment.';

export async function fetchMyStats(): Promise<StatsReply> {
  try {
    const response = await fetch('/api/stats/me');
    return response.ok ? ((await response.json()) as StatsReply) : { ok: false, error: FAILED };
  } catch {
    return { ok: false, error: FAILED };
  }
}

/** Le classement demandé, ou un message d'erreur. */
export async function fetchLeaderboard(kind: LeaderboardKind): Promise<LeaderboardReply | string> {
  try {
    const response = await fetch(`/api/stats/leaderboard?by=${kind}`);
    return response.ok ? ((await response.json()) as LeaderboardReply) : FAILED;
  } catch {
    return FAILED;
  }
}
