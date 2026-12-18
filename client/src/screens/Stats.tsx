import { useEffect, useState } from 'react';
import {
  ACHIEVEMENTS,
  DIFFICULTIES,
  LEADERBOARDS,
  MODE_NAMES,
  WIN_RATE_MIN_GAMES,
  type AchievementView,
  type LeaderboardKind,
  type LeaderboardReply,
  type MatchSummary,
  type PlayerStats,
  type StatsReply,
} from '@quiz/shared';
import { openAccountPage, openPlayer, useAccount } from '../net/account';
import { fetchLeaderboard, fetchMyStats } from '../net/stats';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import ErrorMessage from '../ui/ErrorMessage';
import XpBar from '../ui/XpBar';

const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

/** « 3 min 05 s » */
function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} s`;
}

const percent = (value: number | null) => (value === null ? '—' : `${value} %`);

// ---------- Mes statistiques (dans le profil) ----------

/** Statistiques, succès et dernières parties du joueur connecté. */
export function MyStats() {
  const [reply, setReply] = useState<StatsReply | null>(null);

  useEffect(() => {
    let current = true;
    void fetchMyStats().then((r) => current && setReply(r));
    // Si l'écran se ferme avant la réponse, on ne la range pas.
    return () => {
      current = false;
    };
  }, []);

  if (!reply) return <p className="panel p-6">Chargement des statistiques…</p>;
  if (!reply.ok) return <ErrorMessage error={reply.error} />;
  return (
    <StatsSections
      title="Mes statistiques"
      noGames="Aucune partie pour l’instant. Jouez une partie en étant connecté : elle apparaîtra ici."
      stats={reply.stats}
      achievements={reply.achievements}
      history={reply.history}
    />
  );
}

/** Statistiques, succès et dernières parties d'un joueur (le sien, ou un autre depuis son profil). */
export function StatsSections({
  title,
  noGames,
  stats,
  achievements,
  history,
}: {
  title: string;
  /** Texte à la place de l'historique quand il est vide. */
  noGames: string;
  stats: PlayerStats;
  achievements: AchievementView[];
  history: MatchSummary[];
}) {
  const unlocked = new Map(achievements.map((a) => [a.code, a.unlockedAt]));

  return (
    <div className="flex flex-col gap-6">
      <div className="panel flex flex-col gap-4 p-6">
        <h2 className="title-gothic text-5xl">{title}</h2>
        <XpBar xp={stats.xp} />
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Tile label="Parties" value={stats.games} />
          <Tile label="Victoires" value={stats.wins} />
          <Tile label="Défaites" value={stats.losses} />
          <Tile label="% de victoires" value={percent(stats.winRate)} />
          <Tile label="Bonnes réponses" value={percent(stats.accuracy)} />
          <Tile label="Rang (XP)" value={stats.rank === null ? '—' : `n° ${stats.rank}`} />
        </dl>
        <p className="text-sm text-parchment/70">
          {stats.xp} XP en tout · {stats.correct} bonnes réponses sur {stats.answered} questions.
        </p>
      </div>

      <div className="panel flex flex-col gap-4 p-6">
        <h2 className="title-gothic text-5xl">
          Succès <span className="text-3xl">{unlocked.size}/{ACHIEVEMENTS.length}</span>
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {ACHIEVEMENTS.map(({ code, name, description }) => {
            const date = unlocked.get(code);
            return (
              <li key={code} className={`border-[3px] border-ink px-3 py-2 ${date ? 'bg-stone-700' : 'bg-stone-950 opacity-60'}`}>
                <span className={`block font-semibold ${date ? 'text-gold-400' : 'text-parchment/80'}`}>
                  {date ? '★ ' : '☆ '}
                  {name}
                </span>
                <span className="block text-sm">{description}</span>
                <span className="block text-sm text-parchment/70">{date ? `Obtenu le ${dateFormat.format(new Date(date))}` : 'Pas encore obtenu'}</span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="panel flex flex-col gap-4 p-6">
        <h2 className="title-gothic text-5xl">Dernières parties</h2>
        {history.length === 0 ? (
          <p>{noGames}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {history.map((match) => (
              <HistoryLine key={match.id} match={match} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="border-[3px] border-ink bg-stone-950 px-3 py-2">
      <dt className="text-sm text-parchment/70">{label}</dt>
      <dd className="text-2xl font-semibold text-gold-300">{value}</dd>
    </div>
  );
}

function HistoryLine({ match }: { match: MatchSummary }) {
  const mode = match.solo ? 'Aventure en solo' : MODE_NAMES[match.mode];
  const difficulty = DIFFICULTIES.find((d) => d.id === match.difficulty)?.name ?? match.difficulty;
  return (
    <li className="flex flex-col gap-1 border-[3px] border-ink bg-stone-950 px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">
          {mode} · {difficulty}
        </span>
        <span className={`border-2 border-ink px-2 text-sm font-semibold ${match.won ? 'bg-emerald-600' : 'bg-blood-500'}`}>
          {match.won ? 'Victoire' : 'Défaite'}
        </span>
      </div>
      <span className="text-sm text-parchment/70">
        {dateFormat.format(new Date(match.playedAt))} · {formatDuration(match.durationMs)}
      </span>
      <span>
        {match.xp} XP · {match.correct}/{match.answered} bonnes réponses
      </span>
      {match.teammates.length > 0 && <span className="text-sm">Avec : {match.teammates.join(', ')}</span>}
      {match.opponents.length > 0 && <span className="text-sm">Contre : {match.opponents.join(', ')}</span>}
    </li>
  );
}

// ---------- Classement ----------

const KINDS = Object.keys(LEADERBOARDS) as LeaderboardKind[];

/** Les trois classements, avec un onglet chacun. Visible par tous ; un invité est invité à se connecter pour y entrer. */
export function Leaderboard() {
  const [kind, setKind] = useState<LeaderboardKind>('xp');
  const [reply, setReply] = useState<LeaderboardReply | string | null>(null);
  const myId = useAccount((s) => s.me?.id);

  useEffect(() => {
    let current = true;
    setReply(null);
    void fetchLeaderboard(kind).then((r) => current && setReply(r));
    return () => {
      current = false;
    };
  }, [kind]);

  const format = (value: number) => (kind === 'winRate' ? `${value} %` : String(value));

  return (
    <div className="panel flex flex-col gap-4 p-6">
      <h2 className="title-gothic text-5xl">Classement</h2>
      {myId === undefined && (
        <div className="flex flex-col gap-3 border-[3px] border-ink bg-stone-950 p-3 sm:flex-row sm:items-center sm:justify-between">
          <p>Connectez-vous pour gagner de l’XP et apparaître dans le classement.</p>
          <Button onClick={() => openAccountPage('login')} className="shrink-0">
            Se connecter
          </Button>
        </div>
      )}

      <div role="tablist" aria-label="Type de classement" className="flex flex-wrap gap-2">
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            id={`classement-${k}`}
            aria-selected={k === kind}
            aria-controls="classement-tableau"
            onClick={() => setKind(k)}
            className={`border-[3px] border-ink px-3 py-1 font-semibold shadow-[0_3px_0_var(--color-ink)] focus:outline-none focus-visible:ring-4 focus-visible:ring-gold-300 ${k === kind ? 'bg-gold-400 text-ink' : 'bg-stone-600 hover:bg-stone-700'}`}
          >
            {LEADERBOARDS[k].name}
          </button>
        ))}
      </div>
      {kind === 'winRate' && <p className="text-sm text-parchment/70">Seuls les joueurs avec {WIN_RATE_MIN_GAMES} parties ou plus sont classés.</p>}

      <div role="tabpanel" id="classement-tableau" aria-labelledby={`classement-${kind}`}>
        {reply === null ? (
          <p>Chargement…</p>
        ) : typeof reply === 'string' ? (
          <ErrorMessage error={reply} />
        ) : reply.entries.length === 0 ? (
          <p>Personne n’est encore classé. Jouez une partie en étant connecté pour être le premier !</p>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b-[3px] border-ink text-sm text-parchment/70">
                <th scope="col" className="py-1 pr-2">Rang</th>
                <th scope="col" className="py-1 pr-2">Joueur</th>
                <th scope="col" className="py-1 pr-2 text-right">{LEADERBOARDS[kind].column}</th>
                <th scope="col" className="hidden py-1 pr-2 text-right sm:table-cell">Parties</th>
                <th scope="col" className="hidden py-1 text-right sm:table-cell">Niveau</th>
              </tr>
            </thead>
            <tbody>
              {reply.entries.map((entry) => (
                <tr key={entry.userId} className={`border-b-2 border-ink/60 ${entry.userId === myId ? 'bg-stone-700' : ''}`}>
                  <td className="py-2 pr-2 font-semibold text-gold-300">{entry.rank}</td>
                  <td className="py-2 pr-2">
                    {/* Un bouton, pas un lien : il change d'écran sans changer l'adresse de la page. */}
                    <button type="button" onClick={() => openPlayer(entry.userId)} className="flex items-center gap-2 text-left hover:text-gold-300 hover:underline">
                      <Avatar me={{ id: entry.userId, avatarUrl: entry.avatarUrl }} size={32} />
                      <span className="truncate">
                        {entry.username}
                        {entry.userId === myId && ' (vous)'}
                      </span>
                    </button>
                  </td>
                  <td className="py-2 pr-2 text-right font-semibold">{format(entry.value)}</td>
                  <td className="hidden py-2 pr-2 text-right sm:table-cell">{entry.games}</td>
                  <td className="hidden py-2 text-right sm:table-cell">{entry.level}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
