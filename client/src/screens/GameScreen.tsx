import { lazy, Suspense, useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  ANGEL_DIE,
  ANGEL_GIFTS,
  BIOME_NAMES,
  CATEGORIES,
  DIFFICULTIES,
  HERO_POWERS,
  type BiomeId,
  type AngelGift,
  type GameView,
  type PathStep,
  type TeamPlayerView,
  type TeamView,
  type Victory,
} from '@quiz/shared';
import { socket } from '../net/socket';
import { useSolo, useStore } from '../net/store';
import { useRequest } from '../net/useRequest';
import { playLightStep, playSample, playTick } from '../sound';
import Button from '../ui/Button';
import CanvasBoundary from '../ui/CanvasBoundary';
import ErrorMessage from '../ui/ErrorMessage';
import Hearts from '../ui/Hearts';
import Sprite from '../ui/Sprite';
import XpBar from '../ui/XpBar';
import { teamLabel } from '../teamLabel';

// Phaser est lourd : il n'est chargé qu'au lancement de la première partie.
const GameCanvas = lazy(() => import('../game/GameCanvas'));

const LETTERS = ['A', 'B', 'C', 'D'];

/** Temps restant de l'étape en cours, recalculé toutes les `everyMs` tant que `active`. */
function useRemainingMs(team: TeamView, active: boolean, everyMs = 100): number {
  const receivedAt = useStore((s) => s.gameReceivedAt);
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(performance.now()), everyMs);
    return () => clearInterval(timer);
  }, [active, everyMs]);
  return Math.max(0, team.phaseRemainingMs - (now - receivedAt));
}

/** La partie : couloir du groupe, barre d'état, question ou ange. En course, le couloir adverse à côté. */
export default function GameScreen() {
  const game = useStore((s) => s.game);
  const [confirmingQuit, setConfirmingQuit] = useState(false);
  const notices = useNotices(game);
  if (!game) return <p className="text-gold-300">Ouverture des portes du donjon…</p>;
  const [mine, rival] = game.teams;
  return (
    <>
      {/* inert : pendant la confirmation, le jeu derrière ne répond plus à la souris ni au clavier. */}
      {/* L'écran de jeu remplit la hauteur restante de la fenêtre (flex-1), sans déborder (min-h-0). */}
      {/* Téléphone couché (short) : le décor à gauche, la question à droite. */}
      <section
        className="flex min-h-0 w-full max-w-6xl flex-1 flex-col gap-4 short:grid short:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] short:grid-rows-[auto_1fr]"
        inert={confirmingQuit}
      >
        <StatusBar team={mine} game={game} onQuit={() => setConfirmingQuit(true)} />
        {/*
          Le décor prend toute la place laissée par la barre d'état et le panneau du bas (flex-1), avec un minimum.
          [container-type:size] : ses enfants peuvent se mesurer à lui (unités cqw / cqh).
        */}
        <div className="flex min-h-[160px] flex-1 justify-center [container-type:size] max-sm:min-h-[110px]">
          {/* Le plus grand rectangle 2:1 qui tient dans la place : largeur = min(toute la largeur, 2 × la hauteur). */}
          <div className="panel relative h-fit w-[min(100cqw,200cqh)] overflow-hidden">
            <CanvasBoundary>
              <Suspense fallback={<div className="aspect-[2/1] w-full bg-[#0c0a10]" />}>
                <GameCanvas team={mine.team} primary />
              </Suspense>
            </CanvasBoundary>
            <PhaseBanner team={mine} />
            <Notices messages={notices} />
          </div>
        </div>
        {/* Hauteur minimale = celle d'une question : le décor garde la même taille entre la marche et les questions. */}
        <div className={`grid min-h-[17.5rem] shrink-0 gap-6 short:min-h-0 ${rival ? 'lg:grid-cols-[1fr_340px]' : ''}`}>
          <ActionPanel team={mine} game={game} />
          {rival && <RivalPanel team={rival} />}
        </div>
      </section>
      {confirmingQuit && <QuitDialog onCancel={() => setConfirmingQuit(false)} />}
    </>
  );
}

// ---------- Quitter la partie ----------

/** Fenêtre de confirmation : on ne quitte pas une partie sur un clic malheureux. */
function QuitDialog({ onCancel }: { onCancel: () => void }) {
  const connected = useStore((s) => s.connected);
  const solo = useSolo();
  return (
    // Clic sur le fond sombre : on annule.
    <div onClick={onCancel} className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/85 p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="quit-title"
        aria-describedby="quit-text"
        // tabIndex -1 : un clic dans la fenêtre lui donne le focus, et les touches restent donc ici.
        tabIndex={-1}
        // Le clic dans la fenêtre ne doit pas remonter jusqu'au fond (qui annulerait).
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          // Sans cela, les touches 1 à 4 voteraient encore dans la question derrière la fenêtre.
          event.stopPropagation();
          if (event.key === 'Escape') onCancel();
        }}
        className="panel flex max-w-md flex-col gap-4 p-6 text-center outline-none [animation:pop-in_0.2s_ease-out]"
      >
        <h2 id="quit-title" className="title-gothic text-5xl">
          Quitter la partie ?
        </h2>
        <p id="quit-text">
          {solo ? "L'aventure s'arrêtera ici" : 'Votre groupe continuera sans vous'} et la partie comptera comme une défaite.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          {/* Le choix sans risque a le focus : Entrée par réflexe ne fait pas quitter. */}
          <Button autoFocus onClick={onCancel}>
            Continuer à jouer
          </Button>
          <Button variant="danger" disabled={!connected} onClick={() => socket.emit('lobby:leave')}>
            Quitter
          </Button>
        </div>
        {!connected && <p className="text-sm text-blood-400">Connexion au serveur perdue : impossible de quitter proprement.</p>}
      </div>
    </div>
  );
}

/** Garde à l'écran, quelques secondes, les messages de passage : départs, pouvoirs lancés. */
const NOTICE_MS = 5000;

/**
 * Compare chaque état reçu au précédent pour en tirer des messages : un joueur a quitté la partie,
 * ou un membre du groupe vient de lancer son pouvoir.
 */
function useNotices(game: GameView | null): string[] {
  const [messages, setMessages] = useState<string[]>([]);
  // Joueurs vus dans l'état précédent. Un ref ne redessine pas l'écran quand il change.
  const previous = useRef<Map<string, TeamPlayerView> | null>(null);
  useEffect(() => {
    if (!game) return;
    const current = new Map(game.teams.flatMap((t) => t.players.map((p) => [p.id, p] as const)));
    const before = previous.current;
    previous.current = current;
    if (!before) return; // Premier état reçu : rien ne s'est encore passé.
    const gone = [...before.values()].filter((p) => !current.has(p.id) && p.id !== game.you.id).map((p) => `${p.name} a quitté la partie`);
    // Pouvoirs : seulement ceux de son propre groupe (le premier de la liste).
    const powers = game.teams[0].players
      .filter((p) => p.powerUsed && before.get(p.id)?.powerUsed === false)
      .map((p) => `${p.id === game.you.id ? 'Vous' : p.name} : ${HERO_POWERS[p.hero].name} ! ${HERO_POWERS[p.hero].used}`);
    const fresh = [...gone, ...powers];
    if (fresh.length === 0) return;
    setMessages((list) => [...list, ...fresh]);
    // Chaque message disparaît seul. Pas de nettoyage du minuteur : retirer un message déjà retiré ne fait rien.
    setTimeout(() => setMessages((list) => list.filter((m) => !fresh.includes(m))), NOTICE_MS);
  }, [game]);
  return messages;
}

function Notices({ messages }: { messages: string[] }) {
  if (messages.length === 0) return null;
  return (
    // Par-dessus le haut du décor : un message de passage ne doit pas pousser le reste de l'écran.
    <div role="status" className="pointer-events-none absolute inset-x-0 top-2 flex flex-col items-center gap-1">
      {messages.map((message, i) => (
        <p key={`${message}-${i}`} className="border-2 border-ink bg-stone-900 px-3 py-1 text-sm font-semibold [animation:pop-in_0.25s_ease-out]">
          {message}
        </p>
      ))}
    </div>
  );
}

// ---------- Barre d'état ----------

function StatusBar({ team, game, onQuit }: { team: TeamView; game: GameView; onQuit: () => void }) {
  const xp = team.players.find((p) => p.id === game.you.id)?.xp ?? 0;
  const solo = useSolo();
  let label = 'Le groupe';
  if (game.mode === 'race') label = teamLabel(team.name, team.players).label;
  else if (solo) label = 'Vos cœurs';
  return (
    // Petit écran : cœurs et « Quitter » sur la première ligne, parcours et niveau sur la seconde (order).
    <div className="panel flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2 max-sm:gap-x-3 max-sm:px-3 short:col-span-2 short:gap-x-3 short:py-1">
      <div className="flex items-center gap-3 max-sm:gap-2">
        <span className="font-semibold text-gold-400 max-sm:text-sm">{label}</span>
        <Hearts value={team.hearts} max={team.maxHearts} />
      </div>
      <PathProgress team={team} />
      <div className="flex min-w-44 items-center gap-2 max-sm:order-3 max-sm:min-w-20 max-sm:flex-1 short:min-w-32 [@media(max-width:800px)]:short:hidden" title="Expérience gagnée pendant cette partie">
        <XpBar xp={xp} />
        <span className="text-sm text-parchment/70 max-sm:hidden">{xp} XP</span>
      </div>
      {/* Pendant l'animation de fin, le résultat est acquis : l'écran de résultat, juste après, a son propre bouton. */}
      {team.phase !== 'won' && team.phase !== 'lost' && (
        <Button variant="danger" onClick={onQuit} className="px-3 py-1 text-base max-sm:order-1 max-sm:px-2 max-sm:py-0.5 max-sm:text-sm short:px-2 short:py-0.5 short:text-sm">
          Quitter
        </Button>
      )}
    </div>
  );
}

/** Nom et symbole d'une case du parcours (les monstres ordinaires montrent leur numéro de combat). */
function stepLook(step: PathStep): { label: string; icon?: string } {
  if (step.kind === 'angel') return { label: 'Ange', icon: '✚' };
  if (step.rank === 'final') return { label: 'Boss final', icon: '♛' };
  if (step.rank === 'boss') return { label: 'Boss', icon: '☠' };
  return { label: step.count > 1 ? `Groupe de ${step.count} monstres` : 'Monstre' };
}

/** Le parcours, région par région : une case par rencontre, celle en cours en surbrillance. */
function PathProgress({ team }: { team: TeamView }) {
  const compact = team.path.length > 8;
  const legs: { biome: BiomeId; steps: { step: PathStep; index: number; fight: number }[] }[] = [];
  let fight = 0;
  team.path.forEach((step, index) => {
    if (step.kind === 'monster') fight++;
    const last = legs.at(-1);
    if (last?.biome === step.biome) last.steps.push({ step, index, fight });
    else legs.push({ biome: step.biome, steps: [{ step, index, fight }] });
  });
  return (
    <ol className="flex flex-wrap items-end gap-x-3 gap-y-1 max-sm:order-2" aria-label={`Étape ${team.step + 1} sur ${team.path.length}`}>
      {legs.map(({ biome, steps }) => (
        // Petit écran : seulement la région en cours, sinon le parcours prend trois lignes.
        <li key={biome} className={`flex flex-col gap-0.5 ${steps.some((s) => s.index === team.step) ? '' : 'max-sm:hidden short:hidden'}`}>
          {legs.length > 1 && <span className="text-xs text-gold-300">{BIOME_NAMES[biome]}</span>}
          <ol className="flex items-center gap-1">
            {steps.map(({ step, index, fight }) => {
              const done = index < team.step || (index === team.step && team.phase === 'won');
              const current = index === team.step && !done;
              const { label, icon } = stepLook(step);
              return (
                <li
                  key={index}
                  title={label}
                  className={`flex items-center justify-center border-2 border-ink font-semibold ${compact ? 'h-7 min-w-7 px-0.5 text-xs' : 'h-8 min-w-8 px-1 text-sm max-sm:h-7 max-sm:min-w-7'} ${
                    current ? 'bg-gold-400 text-ink ring-2 ring-gold-300' : done ? 'bg-stone-600 text-parchment/60 line-through' : 'bg-stone-900 text-parchment/80'
                  }`}
                >
                  {icon ?? fight}
                </li>
              );
            })}
          </ol>
        </li>
      ))}
    </ol>
  );
}

/** Grand message au milieu du couloir : résultat d'un vote, victoire, défaite. */
function PhaseBanner({ team }: { team: TeamView }) {
  const solo = useSolo();
  let text: string | null = null;
  let tone = 'text-gold-400';
  const step = team.path[team.step];
  const newRegion = team.step === 0 || team.path[team.step - 1].biome !== step.biome;
  if (team.phase === 'walk' && newRegion) text = BIOME_NAMES[step.biome];
  else if (team.phase === 'reveal' && team.reveal) {
    const { outcome, teamAnswer, killed, damage, shield } = team.reveal;
    const group = (team.monster?.count ?? 1) > 1;
    // Vaincu par la bonne réponse, ou par la flèche de la Chasseresse malgré une erreur.
    if (killed) text = group ? 'Tous vaincus !' : `${team.monster?.name ?? 'Le monstre'} tombe !`;
    else if (outcome === 'hit') text = damage > 1 ? 'Coup double !' : 'Bonne réponse !';
    else if (outcome === 'parry') {
      text = 'Parade !';
      tone = 'text-parchment';
    } else if (shield) text = 'Le bouclier tient bon !';
    else {
      tone = 'text-blood-400';
      // Seul, il n'y a jamais d'égalité : pas de réponse veut dire que le temps est écoulé.
      if (teamAnswer !== null) text = damage > 1 && team.monster?.rank === 'minion' ? 'Tous faux : double coup !' : 'Mauvaise réponse !';
      else if (solo) text = 'Temps écoulé…';
      else text = Object.values(team.reveal.votes).every((v) => v === null) ? 'Personne n’a répondu…' : 'Pas de majorité !';
    }
  } else if (team.phase === 'won') text = 'Victoire !';
  else if (team.phase === 'lost') {
    text = solo ? 'Le donjon l’emporte…' : 'Le groupe est tombé…';
    tone = 'text-blood-400';
  } else if (team.phase === 'angelReveal' && team.angelGift) text = team.angelGift === 'nothing' ? 'Rien du tout…' : `${ANGEL_GIFTS[team.angelGift].name} !`;
  if (!text) return null;
  return (
    <div key={team.beat} className="pointer-events-none absolute inset-x-0 top-[12%] flex justify-center [animation:pop-in_0.35s_ease-out]">
      <p className={`title-gothic text-center text-[clamp(2.5rem,14cqh,4.5rem)] ${tone}`}>{text}</p>
    </div>
  );
}

// ---------- Question, ange, marche ----------

/** Texte de victoire : le boss final n'est vaincu que si le groupe l'a vraiment affronté. */
const VICTORY_TEXT: Record<Victory, string> = {
  boss: 'Le boss final est vaincu !',
  rivalFell: 'Victoire ! Vos rivaux sont tombés.',
  rivalLeft: 'Victoire ! Vos rivaux ont quitté la partie.',
};

function ActionPanel({ team, game }: { team: TeamView; game: GameView }) {
  // Un hook s'appelle toujours avant les `return` anticipés (règle des hooks).
  const solo = useSolo();
  if ((team.phase === 'question' || team.phase === 'reveal') && team.question) return <QuestionPanel team={team} game={game} />;
  if (team.phase === 'angel' || team.phase === 'angelReveal') return <AngelPanel team={team} />;
  let text = solo ? 'Vous avancez dans le couloir…' : 'Le groupe avance dans le couloir…';
  if (team.phase === 'walk') {
    const step = team.path[team.step];
    const monster = team.monster;
    if (step.kind === 'angel') text = 'Une lumière brille au bout du chemin…';
    else if (monster && monster.count > 1) text = `${monster.name} ×${monster.count} approchent !`;
    else text = `${monster?.name ?? 'Un monstre'} approche !`;
  } else if (team.phase === 'won')
    text = team.victory && team.victory !== 'boss' ? VICTORY_TEXT[team.victory] : `Victoire sur ${team.monster?.name ?? 'le boss final'} !`;
  else if (team.phase === 'lost') text = 'Plus aucun cœur…';
  return (
    <div className="panel flex items-center justify-center p-6 short:p-3">
      <p className="title-gothic text-center text-5xl max-sm:text-4xl short:text-3xl">{text}</p>
    </div>
  );
}

function Timer({ team }: { team: TeamView }) {
  const active = team.phase === 'question';
  const remaining = useRemainingMs(team, active);
  const seconds = Math.ceil(remaining / 1000);
  const lastTick = useRef(0);
  useEffect(() => {
    if (!active || seconds > 5 || seconds <= 0 || seconds === lastTick.current) return;
    lastTick.current = seconds;
    playTick(seconds <= 3);
  }, [seconds, active]);
  const fraction = active && team.phaseDurationMs > 0 ? remaining / team.phaseDurationMs : 0;
  return (
    <div className="flex items-center gap-3">
      <div className="h-4 flex-1 border-2 border-ink bg-stone-950">
        <div className={`h-full ${seconds <= 5 ? 'bg-blood-400' : 'bg-gold-400'}`} style={{ width: `${fraction * 100}%`, transition: 'width 100ms linear' }} />
      </div>
      <span className={`w-12 text-right text-2xl font-semibold ${active && seconds <= 5 ? 'text-blood-400 [animation:shake_0.3s_infinite]' : ''}`}>{active ? `${seconds}s` : ''}</span>
    </div>
  );
}

function QuestionPanel({ team, game }: { team: TeamView; game: GameView }) {
  const question = team.question!;
  const reveal = team.phase === 'reveal' ? team.reveal : null;
  const myVote = game.you.vote;
  const { send, error } = useRequest();
  const category = CATEGORIES.find((c) => c.id === question.category)?.name;
  const difficulty = DIFFICULTIES.find((d) => d.id === question.difficulty)?.name;
  const panel = useRef<HTMLDivElement>(null);

  async function vote(choice: number) {
    if (reveal || choice === myVote || question.removed.includes(choice)) return;
    playSample('select', 0.4);
    await send((ack) => socket.emit('game:vote', choice, ack));
  }

  // Touches 1 à 4 (ou A à D) pour répondre ; seulement 1-2 (A-B) pour une question à deux choix.
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    // Une fenêtre est ouverte par-dessus (« Quitter ? », résultat, partie ouverte ailleurs) : le jeu est inerte,
    // les touches ne votent pas. Le focus peut être hors de la fenêtre (en-tête), d'où ce test.
    if (panel.current?.closest('[inert]')) return;
    const index = Math.max(['1', '2', '3', '4'].indexOf(event.key), LETTERS.indexOf(event.key.toUpperCase()));
    if (index >= 0 && index < question.choices.length) void vote(index);
  });
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const votersOf = (choice: number) => (reveal ? team.players.filter((p) => reveal.votes[p.id] === choice) : []);

  return (
    <div ref={panel} className="panel relative flex flex-col gap-3 p-4 max-sm:gap-2 max-sm:p-3 short:gap-1.5 short:p-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm short:min-h-9">
        <span className="border-2 border-ink bg-stone-950 px-2 py-0.5 font-semibold text-gold-300">
          {category} · {difficulty}
        </span>
        {question.shield && <PowerBadge text="Bouclier levé" />}
        {question.arrow && <PowerBadge text="Flèche encochée" />}
        <span className="ml-auto text-parchment/70 short:hidden">
          Question {question.number}
          <span className="max-sm:hidden"> · {team.monster?.name} pose la question</span>
        </span>
      </div>
      {/*
        L'image se met à droite de la question et des réponses (pas en dessous) : le panneau ne grandit presque pas.
        Petit écran : à droite de la question seulement, pour laisser toute la largeur aux réponses.
      */}
      <div
        className={`grid grid-rows-[auto_auto_1fr] gap-x-4 gap-y-3 max-sm:gap-y-2 short:gap-y-1.5 ${question.image ? 'grid-cols-[minmax(0,1fr)_fit-content(30%)]' : 'grid-cols-[minmax(0,1fr)]'}`}
      >
        <h3 className="text-xl leading-snug font-semibold max-sm:text-lg sm:text-2xl short:text-lg short:leading-tight">{question.text}</h3>
        {/* Colonne et ligne écrites : sinon la grille mettrait le minuteur dans la colonne de l'image. */}
        <div className="col-start-1 row-start-2">
          <Timer team={team} />
        </div>
        <div className={`col-start-1 row-start-3 grid grid-cols-2 gap-2 self-start ${question.image ? 'max-sm:col-end-3' : ''}`}>
          {question.choices.map((choice, i) => {
            const mine = myVote === i;
            // Retirée par le Mage : on la voit encore (la grille reste en 2 × 2), barrée.
            const removed = question.removed.includes(i);
            let look = mine ? 'bg-gold-400 text-ink' : 'bg-stone-700 hover:bg-stone-600';
            if (removed) look = 'bg-stone-950 text-parchment/30 line-through';
            if (reveal) {
              if (i === reveal.correct) look = 'bg-emerald-600 text-parchment';
              else if (i === reveal.teamAnswer || mine) look = 'bg-blood-500 text-parchment';
              else look = 'bg-stone-800 text-parchment/50';
            }
            const voters = votersOf(i);
            // Réponse très longue : plus petite sur un petit écran, pour que les quatre restent visibles.
            const size = choice.length > 40 ? 'max-sm:text-sm short:text-sm' : 'max-sm:text-base short:text-base';
            return (
              <button
                key={i}
                type="button"
                disabled={!!reveal || removed}
                onClick={() => void vote(i)}
                aria-pressed={mine}
                className={`relative flex min-h-14 items-center gap-3 border-[3px] border-ink px-3 py-1.5 text-left text-lg font-semibold max-sm:gap-2 max-sm:px-2 max-sm:leading-tight short:min-h-11 short:gap-2 short:px-2 short:py-0.5 short:leading-tight ${size} shadow-[0_4px_0_var(--color-ink)] transition-colors active:translate-y-1 active:shadow-none disabled:active:translate-y-0 ${look} ${
                  reveal && i === reveal.teamAnswer ? 'ring-4 ring-gold-300' : ''
                }`}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center border-2 border-ink bg-stone-950 text-gold-300 max-sm:h-6 max-sm:w-6 short:h-6 short:w-6">{LETTERS[i]}</span>
                {/* min-w-0 et wrap-break-word : un mot très long passe à la ligne au lieu de sortir du bouton. */}
                <span className="min-w-0 flex-1 wrap-break-word">{choice}</span>
                {voters.length > 0 && <VoterIcons voters={voters} />}
              </button>
            );
          })}
        </div>
        {question.image && (
          <img
            src={`/assets/quiz/${question.image}`}
            alt=""
            className="col-start-2 row-start-1 row-end-4 max-h-56 w-auto max-w-full self-center border-[3px] border-ink object-contain max-sm:row-end-3 max-sm:max-h-28 short:max-h-40"
          />
        )}
      </div>
      {/* Téléphone couché : le pouvoir monte en haut à droite, à côté de la catégorie. */}
      <div className="flex flex-wrap items-center justify-between gap-2 short:absolute short:top-2 short:right-2">
        <VoteStatus team={team} reveal={!!reveal} />
        <PowerButton team={team} game={game} />
      </div>
      <ErrorMessage error={error} />
    </div>
  );
}

/** Rappel d'un pouvoir en attente pour cette question (bouclier, flèche). */
function PowerBadge({ text }: { text: string }) {
  return <span className="border-2 border-ink bg-gold-500/30 px-2 py-0.5 font-semibold text-gold-300">{text}</span>;
}

/** Le pouvoir de son héros : une fois par partie (sauf si l'ange le rend), pendant une question. */
function PowerButton({ team, game }: { team: TeamView; game: GameView }) {
  const { send, error } = useRequest();
  const connected = useStore((s) => s.connected);
  const me = team.players.find((p) => p.id === game.you.id);
  const question = team.question;
  if (!me || !question) return null;
  const power = HERO_POWERS[me.hero];
  // Le Mage ne peut rien retirer d'une question à deux choix : il donnerait la réponse.
  const useless = me.hero === 'wizard' && question.choices.length < 4;
  let label = power.name;
  if (me.powerUsed) label = `${power.name} (utilisé)`;
  else if (useless) label = `${power.name} (pas sur Vrai ou Faux)`;
  return (
    <div className="ml-auto flex flex-col items-end gap-1">
      <Button
        disabled={me.powerUsed || useless || team.phase !== 'question' || !connected}
        title={power.description}
        onClick={() => void send((ack) => socket.emit('game:power', ack))}
        className="px-3 py-1 text-base max-sm:py-1 max-sm:text-base short:py-0.5 short:text-sm"
      >
        Pouvoir : {label}
      </Button>
      <ErrorMessage error={error} />
    </div>
  );
}

/** Petites têtes des héros qui ont voté pour une réponse (après la révélation). */
function VoterIcons({ voters }: { voters: TeamPlayerView[] }) {
  return (
    // Petit écran : à cheval sur le bord du bouton, pour ne pas prendre la place de la réponse.
    <span className="flex -space-x-3 max-sm:absolute max-sm:-top-4 max-sm:right-1 short:absolute short:-top-4 short:right-1">
      {voters.map((p) => (
        <span key={p.id} title={p.name} className="h-9 w-9 overflow-hidden border-2 border-ink bg-stone-950">
          <Sprite id={p.hero} height={52} style={{ marginTop: -4, marginLeft: -12 }} />
        </span>
      ))}
    </span>
  );
}

/** Qui a déjà voté (sans dire quoi). */
function VoteStatus({ team, reveal }: { team: TeamView; reveal: boolean }) {
  if (reveal || team.players.length < 2) return null;
  const voted = team.players.filter((p) => p.voted).length;
  return (
    <p className="text-sm text-parchment/70 short:hidden">
      Votes : {voted} / {team.players.length} <span className="max-sm:hidden">— la majorité décide.</span>
      {/* Écran tactile (pointer-coarse) : pas de clavier, donc pas de touches à annoncer. */}
      <span className="max-sm:hidden pointer-coarse:hidden"> Touches 1 à 4 pour répondre.</span>
    </p>
  );
}

/** La lumière fait ce nombre de tours complets avant d'aller s'arrêter sur le cadeau. */
const LIGHT_LAPS = 3;
/** Elle s'arrête un peu avant la fin du tirage, pour laisser voir où elle est tombée (ms). */
const LIGHT_REST_MS = 350;

/** Option éclairée pendant le tirage : la lumière part de la première et ralentit jusqu'au cadeau. */
function litOption(gift: AngelGift, elapsedMs: number, durationMs: number): number {
  const progress = Math.min(1, Math.max(0, elapsedMs / (durationMs - LIGHT_REST_MS)));
  // Nombre total de pas, calculé pour que le dernier tombe pile sur le cadeau.
  const steps = LIGHT_LAPS * ANGEL_DIE.length + ANGEL_DIE.indexOf(gift);
  // 1 - (1 - x)² : rapide au début, lent à la fin.
  return Math.floor((1 - (1 - progress) ** 2) * steps) % ANGEL_DIE.length;
}

/** L'ange tire son cadeau tout seul : la lumière passe d'une option à l'autre et s'arrête sur la bonne. */
function AngelPanel({ team }: { team: TeamView }) {
  const drawing = team.phase === 'angel';
  const remaining = useRemainingMs(team, drawing, 40);
  const gift = team.angelGift ?? 'nothing';
  const lit = drawing ? litOption(gift, team.phaseDurationMs - remaining, team.phaseDurationMs) : ANGEL_DIE.indexOf(gift);
  // Un petit choc à chaque pas de la lumière.
  useEffect(() => {
    if (drawing) playLightStep();
  }, [lit, drawing]);
  return (
    <div className="panel flex flex-col items-center justify-center gap-5 p-4 max-sm:gap-3 max-sm:p-3 short:gap-3 short:p-2">
      <h3 className="title-gothic text-center text-4xl max-sm:text-3xl short:text-2xl">Un ange tire votre cadeau au sort</h3>
      <ul className="grid w-full max-w-3xl grid-cols-2 gap-3">
        {ANGEL_DIE.map((option, i) => {
          let look = 'bg-stone-700';
          if (i === lit) look = drawing ? 'bg-gold-400 text-ink' : 'bg-gold-400 text-ink ring-4 ring-gold-300';
          else if (!drawing) look = 'bg-stone-800 opacity-50';
          return (
            <li key={option} className={`flex min-h-20 flex-col items-center justify-center border-[3px] border-ink px-3 py-2 text-center short:min-h-14 short:py-1 ${look}`}>
              <span className="text-lg leading-tight font-semibold sm:text-xl">{ANGEL_GIFTS[option].name}</span>
              <span className="text-sm">{ANGEL_GIFTS[option].description}</span>
            </li>
          );
        })}
      </ul>
      {/* Lu par les lecteurs d'écran quand la lumière s'arrête. */}
      <p role="status" className="sr-only">
        {drawing ? '' : `${ANGEL_GIFTS[gift].name}. ${ANGEL_GIFTS[gift].description}.`}
      </p>
    </div>
  );
}

// ---------- Course : le groupe adverse ----------

function RivalPanel({ team }: { team: TeamView }) {
  const rival = teamLabel(team.name, team.players);
  return (
    <aside className="panel flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-blood-400">{rival.label}</span>
        <span className="text-sm text-parchment/70">
          Étape {Math.min(team.step + 1, team.path.length)} / {team.path.length}
        </span>
      </div>
      <div className="border-[3px] border-ink">
        <CanvasBoundary>
          <Suspense fallback={<div className="aspect-[2/1] w-full bg-[#0c0a10]" />}>
            <GameCanvas team={team.team} primary={false} />
          </Suspense>
        </CanvasBoundary>
      </div>
      <Hearts value={team.hearts} max={team.maxHearts} size={20} />
      <p className="text-sm text-parchment/70">
        {team.correctAnswers} bonne{team.correctAnswers > 1 ? 's' : ''} réponse{team.correctAnswers > 1 ? 's' : ''}
        {/* Un joueur seul a déjà son pseudo en titre : inutile de le répéter. */}
        {!rival.single && ` · ${team.players.map((p) => p.name).join(', ')}`}
      </p>
    </aside>
  );
}
