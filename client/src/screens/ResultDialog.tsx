import { useEffect } from 'react';
import { HERO_NAMES, XP_PER_LEVEL, type GameResult } from '@quiz/shared';
import { closeResult, socket } from '../net/socket';
import { useStore } from '../net/store';
import { playDefeat } from '../sound';
import Button from '../ui/Button';
import Confetti from '../ui/Confetti';
import Sprite from '../ui/Sprite';

/** Fin de partie : victoire ou défaite, puis l'expérience gagnée par chacun. */
export default function ResultDialog({ result }: { result: GameResult }) {
  const playerId = useStore((s) => s.playerId);
  const me = result.players.find((p) => p.id === playerId);
  const myTeam = me?.team ?? 0;
  const won = result.winner !== null && result.winner === myTeam;
  const minutes = Math.floor(result.durationMs / 60_000);
  const seconds = Math.round((result.durationMs % 60_000) / 1000);

  // La victoire a sa musique (voir sound/soundtrack.ts) ; la défaite, un bruitage.
  useEffect(() => {
    if (!won) playDefeat();
  }, [won]);

  let title = won ? 'Victoire !' : 'Défaite…';
  let subtitle = won ? "L'Archimage est vaincu. Le donjon vous appartient." : 'Le groupe est tombé dans le donjon.';
  if (result.mode === 'race') {
    const winner = result.teams.find((t) => t.won);
    subtitle = winner ? `${winner.name} remportent la course.` : 'Aucun groupe ne remporte la course.';
  }

  const players = [...result.players].sort((a, b) => b.xp - a.xp);

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="result-title" className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-stone-950/85 p-4">
      {won && <Confetti />}
      <div className="panel relative my-auto flex w-full max-w-3xl flex-col gap-5 p-6 [animation:pop-in_0.4s_ease-out] sm:p-8">
        <div className="text-center">
          <h2 id="result-title" className={`title-gothic text-8xl ${won ? '' : 'text-blood-400'}`}>
            {title}
          </h2>
          <p className="mt-2 text-lg">{subtitle}</p>
          <p className="text-sm text-parchment/60">
            Durée : {minutes} min {seconds.toString().padStart(2, '0')} s
          </p>
        </div>

        {result.mode === 'race' && (
          <div className="grid grid-cols-2 gap-3">
            {result.teams.map((t) => (
              <div key={t.team} className={`border-[3px] border-ink p-3 text-center ${t.won ? 'bg-gold-500/25' : 'bg-stone-950/60'}`}>
                <p className="font-semibold text-gold-400">{t.name}</p>
                <p>
                  Étape {Math.min(t.step + 1, t.pathLength)} / {t.pathLength} {t.won && '· vainqueurs'}
                </p>
              </div>
            ))}
          </div>
        )}

        <ul className="flex flex-col gap-2">
          {players.map((p) => {
            const level = 1 + Math.floor(p.xp / XP_PER_LEVEL);
            const progress = (p.xp % XP_PER_LEVEL) / XP_PER_LEVEL;
            return (
              <li key={p.id} className={`flex items-center gap-4 border-[3px] border-ink px-3 py-2 ${p.id === playerId ? 'bg-gold-500/20' : 'bg-stone-950/50'}`}>
                <Sprite id={p.hero} height={48} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {p.name} <span className="text-sm text-parchment/60">· {HERO_NAMES[p.hero]}</span>
                  </p>
                  <p className="text-sm text-parchment/75">
                    {p.correct} bonne{p.correct > 1 ? 's' : ''} réponse{p.correct > 1 ? 's' : ''} sur {p.answered}
                  </p>
                  {/* Barre d'expérience : niveau atteint pendant cette partie. */}
                  <div className="mt-1 flex items-center gap-2">
                    <span className="text-sm font-semibold text-gold-300">Niv. {level}</span>
                    <div className="h-3 flex-1 border-2 border-ink bg-stone-950">
                      <div className="h-full bg-gold-400 transition-[width] duration-1000" style={{ width: `${progress * 100}%` }} />
                    </div>
                  </div>
                </div>
                <span className="text-2xl font-semibold text-gold-400">+{p.xp} XP</span>
              </li>
            );
          })}
        </ul>

        <div className="flex flex-wrap justify-center gap-3">
          <Button autoFocus onClick={closeResult}>
            Retour au salon
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              closeResult();
              socket.emit('lobby:leave');
            }}
          >
            Quitter
          </Button>
        </div>
      </div>
    </div>
  );
}
