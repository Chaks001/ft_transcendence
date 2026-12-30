import { useEffect } from 'react';
import { HERO_NAMES, type GameResult, type Victory } from '@quiz/shared';
import { closeResult, socket } from '../net/socket';
import { hasWon, useSolo, useStore } from '../net/store';
import { playDefeat } from '../sound';
import Button from '../ui/Button';
import Confetti from '../ui/Confetti';
import Sprite from '../ui/Sprite';
import XpBar from '../ui/XpBar';
import { teamLabel } from '../teamLabel';

type Label = ReturnType<typeof teamLabel>;

/**
 * Phrase de victoire d'une course : « Les Lions remportent… » ou « Arthur remporte… » (groupe d'un seul joueur).
 * Le boss final n'est cité que s'il a vraiment été vaincu. Pas de « il » ni « elle » pour un joueur seul : on ne
 * sait pas qui joue, alors les tournures restent neutres.
 */
function raceSentence(winner: Label, rival: Label | undefined, victory: Victory): string {
  const subject = `${winner.label} ${winner.single ? 'remporte' : 'remportent'} la course`;
  if (victory === 'boss') return subject + (winner.single ? ' en vainquant le boss final.' : ' : ils ont vaincu le boss final les premiers.');
  if (rival?.single) return `${subject} : ${rival.label} ${victory === 'rivalFell' ? 'n’a plus de cœurs' : 'a quitté la partie'}.`;
  const their = winner.single ? 'ses' : 'leurs';
  return `${subject} : ${their} rivaux ${victory === 'rivalFell' ? 'sont tombés' : 'ont quitté la partie'}.`;
}

/** Fin de partie : victoire ou défaite, puis l'expérience gagnée par chacun. */
export default function ResultDialog({ result }: { result: GameResult }) {
  const playerId = useStore((s) => s.playerId);
  const connected = useStore((s) => s.connected);
  const won = hasWon(result, playerId);
  const solo = useSolo();
  // On arrondit d'abord aux secondes : sinon 119,6 s donnait « 1 min 60 s ».
  const totalSeconds = Math.round(result.durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  // La victoire a sa musique (voir sound/soundtrack.ts) ; la défaite, un bruitage.
  useEffect(() => {
    if (!won) playDefeat();
  }, [won]);

  const title = won ? 'Victoire !' : 'Défaite…';
  let subtitle = won ? 'Le boss final est vaincu : le château vous appartient.' : 'Le groupe est tombé en chemin.';
  if (solo && !won) subtitle = 'Le donjon a eu raison de vous.';
  // Nom affiché de chaque groupe (avec les joueurs partis en route : c'est le groupe du début de la partie).
  const labels = new Map(result.teams.map((t) => [t.team, teamLabel(t.name, result.players.filter((p) => p.team === t.team))]));
  if (result.mode === 'race') {
    const winner = result.teams.find((t) => t.won);
    const rival = result.teams.find((t) => !t.won);
    subtitle = winner
      ? raceSentence(labels.get(winner.team)!, rival && labels.get(rival.team), winner.victory ?? 'boss')
      : 'Aucun groupe ne remporte la course.';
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
                <p className="font-semibold text-gold-400">{labels.get(t.team)!.label}</p>
                <p>
                  Étape {Math.min(t.step + 1, t.pathLength)} / {t.pathLength} {t.won && (labels.get(t.team)!.single ? '· victoire' : '· vainqueurs')}
                </p>
              </div>
            ))}
          </div>
        )}

        <ul className="flex flex-col gap-2">
          {players.map((p) => (
            <li key={p.id} className={`flex items-center gap-4 border-[3px] border-ink px-3 py-2 ${p.id === playerId ? 'bg-gold-500/20' : 'bg-stone-950/50'}`}>
              <Sprite id={p.hero} height={48} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {p.name} <span className="text-sm text-parchment/60">· {HERO_NAMES[p.hero]}</span>
                  {p.left && <span className="ml-2 text-sm text-blood-400">a quitté la partie</span>}
                </p>
                <p className="text-sm text-parchment/75">
                  {p.correct} bonne{p.correct > 1 ? 's' : ''} réponse{p.correct > 1 ? 's' : ''} sur {p.answered}
                </p>
                {/* Niveau atteint pendant cette partie. */}
                <div className="mt-1 flex">
                  <XpBar xp={p.xp} />
                </div>
              </div>
              <span className="text-2xl font-semibold text-gold-400">+{p.xp} XP</span>
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap justify-center gap-3">
          <Button autoFocus onClick={closeResult}>
            Retour au salon
          </Button>
          {/* Hors connexion, la demande partirait plus tard, au retour de la connexion (comme « Quitter la partie ? »). */}
          <Button
            variant="secondary"
            disabled={!connected}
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
