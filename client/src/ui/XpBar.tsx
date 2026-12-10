import { XP_PER_LEVEL } from '@quiz/shared';

/** Niveau atteint et barre d'expérience vers le niveau suivant. */
export default function XpBar({ xp }: { xp: number }) {
  return (
    <div className="flex flex-1 items-center gap-2">
      <span className="text-sm font-semibold text-gold-300">Niv. {1 + Math.floor(xp / XP_PER_LEVEL)}</span>
      <div className="h-3 flex-1 border-2 border-ink bg-stone-950">
        <div className="h-full bg-gold-400 transition-[width] duration-700" style={{ width: `${((xp % XP_PER_LEVEL) / XP_PER_LEVEL) * 100}%` }} />
      </div>
    </div>
  );
}
