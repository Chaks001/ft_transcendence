import { useState } from 'react';
import {
  CATEGORIES,
  DIFFICULTIES,
  GAME_LENGTHS,
  HEROES,
  HERO_NAMES,
  HERO_POWERS,
  MAX_TEAM_SIZE,
  MODE_NAMES,
  TEAM_NAMES,
  type GameLength,
  type LobbyPlayer,
  type LobbySettings,
  type LobbyState,
  type Mode,
  type TeamId,
} from '@quiz/shared';
import { socket } from '../net/socket';
import { useStore } from '../net/store';
import { useRequest } from '../net/useRequest';
import Button from '../ui/Button';
import ErrorMessage from '../ui/ErrorMessage';
import Sprite from '../ui/Sprite';

const MODE_TEXT: Record<Mode, string> = {
  coop: "Tout le monde ensemble contre le donjon.",
  race: 'Deux groupes, mêmes questions : le premier à vaincre le boss final gagne.',
};
/** En solo, l'aventure se fait seul et la course est impossible. */
const SOLO_MODE_TEXT: Record<Mode, string> = {
  coop: 'Vous face au donjon.',
  race: 'Se joue à plusieurs : créez un salon.',
};

/** Salle d'attente : code à partager, choix du héros, réglages de l'hôte, lancement. */
export default function Lobby({ lobby }: { lobby: LobbyState }) {
  const playerId = useStore((s) => s.playerId);
  const connected = useStore((s) => s.connected);
  const { send, pending, error } = useRequest();
  const disabled = !connected || pending;
  const me = lobby.players.find((p) => p.id === playerId);
  const { settings } = lobby;
  const isHost = !!me?.isHost;
  const race = settings.mode === 'race';

  // Les réglages ne sont jamais `disabled` : un champ désactivé est dessiné en gris, coché ou non, et on ne verrait
  // plus ce qui est choisi. À la place, un invité (ou une demande déjà en cours) ne déclenche simplement rien.
  // Le serveur vérifie de toute façon que seul l'hôte peut changer les réglages.
  const changeSettings = (patch: Partial<LobbySettings>) => {
    if (!isHost || disabled) return;
    void send((ack) => socket.emit('lobby:setSettings', { ...settings, ...patch }, ack));
  };
  /** Classes d'une option : l'hôte peut cliquer ; un invité voit le choix en clair et les autres options estompées. */
  const optionLook = (chosen: boolean) => (isHost ? 'cursor-pointer' : `cursor-default ${chosen ? '' : 'opacity-50'}`);

  function toggleCategory(id: (typeof CATEGORIES)[number]['id']) {
    const categories = settings.categories.includes(id) ? settings.categories.filter((c) => c !== id) : [...settings.categories, id];
    changeSettings({ categories });
  }

  return (
    <section className="panel flex w-full max-w-6xl flex-col gap-6 p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        {lobby.solo ? <h2 className="title-gothic text-6xl">Aventure en solo</h2> : <CodeToShare code={lobby.code} />}
        {/* Hors connexion, Socket.IO garderait la demande et l'enverrait au retour : on sortirait du salon plus tard, sans comprendre. */}
        <Button variant="danger" disabled={!connected} onClick={() => socket.emit('lobby:leave')}>
          Quitter
        </Button>
      </div>

      {/* Les groupes */}
      <div className={`grid gap-5 ${race ? 'lg:grid-cols-2' : ''}`}>
        {((race ? [0, 1] : [0]) as TeamId[]).map((team) => (
          <TeamBox
            key={team}
            title={race ? TEAM_NAMES[team] : lobby.solo ? 'Vous' : 'Le groupe'}
            showCount={!lobby.solo}
            team={team}
            players={lobby.players.filter((p) => p.team === team)}
            me={me}
            canJoin={race && me?.team !== team && !disabled}
            onJoin={() => void send((ack) => socket.emit('lobby:setTeam', team, ack))}
          />
        ))}
      </div>

      {/* Choix du héros */}
      {me && (
        <div>
          <h3 className="text-xl font-semibold text-gold-400">Votre héros</h3>
          <p className="text-sm text-parchment/70">
            Chaque héros a un pouvoir, à lancer une fois par partie pendant une question. Un ange peut vous le rendre.{' '}
            {!lobby.solo && 'Un héros pris par un membre de votre groupe est grisé.'}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {HEROES.map((hero) => {
              const chosen = me.hero === hero;
              // Pris par un autre membre de mon groupe : on ne peut plus le choisir.
              const owner = lobby.players.find((p) => p.id !== me.id && p.team === me.team && p.hero === hero);
              const power = HERO_POWERS[hero];
              return (
                <button
                  key={hero}
                  type="button"
                  disabled={disabled || !!owner}
                  aria-pressed={chosen}
                  title={owner ? `Déjà pris par ${owner.name}` : undefined}
                  onClick={() => !chosen && void send((ack) => socket.emit('lobby:setHero', hero, ack))}
                  className={`flex flex-col items-center gap-1 border-[3px] border-ink px-2 pt-3 pb-2 shadow-[0_4px_0_var(--color-ink)] transition-colors ${
                    chosen ? 'bg-gold-500/30 ring-4 ring-gold-400' : owner ? 'cursor-not-allowed bg-stone-950 opacity-50 grayscale' : 'bg-stone-900 hover:bg-stone-700'
                  }`}
                >
                  <Sprite id={hero} height={76} />
                  <span className="font-semibold">{HERO_NAMES[hero]}</span>
                  {owner ? (
                    <span className="text-sm text-parchment/80">Pris par {owner.name}</span>
                  ) : (
                    <span className="text-center text-sm leading-tight">
                      <span className="text-gold-300">{power.name}</span>
                      <span className="block text-parchment/70">{power.description}</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Réglages (l'hôte seul peut les changer ; les invités les voient) */}
      {!isHost && <p className="-mb-3 text-sm text-parchment/70">Seul l'hôte peut changer les réglages.</p>}
      <div className="grid gap-4 border-[3px] border-ink bg-stone-950/60 p-4 sm:grid-cols-2 xl:grid-cols-4">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 font-semibold text-gold-400">Mode</legend>
          {(['coop', 'race'] as Mode[]).map((mode) => {
            // En solo, seule la course est désactivée (elle y est impossible) : « Aventure » reste en doré.
            const impossible = lobby.solo && mode === 'race';
            const chosen = settings.mode === mode;
            return (
              <label key={mode} className={`flex items-start gap-2 ${impossible ? 'cursor-not-allowed opacity-50' : optionLook(chosen)}`}>
                <input
                  type="radio"
                  name="mode"
                  checked={chosen}
                  disabled={impossible}
                  aria-disabled={!isHost}
                  onChange={() => changeSettings({ mode })}
                  className="mt-1 accent-gold-400"
                />
                <span>
                  <span className="font-semibold">{MODE_NAMES[mode]}</span>
                  <span className="block text-sm text-parchment/70">{(lobby.solo ? SOLO_MODE_TEXT : MODE_TEXT)[mode]}</span>
                </span>
              </label>
            );
          })}
        </fieldset>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 font-semibold text-gold-400">Longueur</legend>
          {(Object.keys(GAME_LENGTHS) as GameLength[]).map((length) => (
            <label key={length} className={`flex items-start gap-2 ${optionLook(settings.length === length)}`}>
              <input type="radio" name="length" checked={settings.length === length} onChange={() => changeSettings({ length })} className="mt-1 accent-gold-400" />
              <span>
                <span className="font-semibold">{GAME_LENGTHS[length].name}</span>
                <span className="block text-sm text-parchment/70">{GAME_LENGTHS[length].description}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 font-semibold text-gold-400">Catégories</legend>
          {CATEGORIES.map(({ id, name }) => {
            const chosen = settings.categories.includes(id);
            return (
              <label key={id} className={`flex items-center gap-2 ${optionLook(chosen)}`}>
                <input type="checkbox" name="categories" value={id} checked={chosen} aria-disabled={!isHost} onChange={() => toggleCategory(id)} className="accent-gold-400" />
                {name}
              </label>
            );
          })}
        </fieldset>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 font-semibold text-gold-400">Difficulté</legend>
          {DIFFICULTIES.map(({ id, name }) => {
            const chosen = settings.difficulty === id;
            return (
              <label key={id} className={`flex items-center gap-2 ${optionLook(chosen)}`}>
                <input type="radio" name="difficulty" checked={chosen} aria-disabled={!isHost} onChange={() => changeSettings({ difficulty: id })} className="accent-gold-400" />
                {name}
              </label>
            );
          })}
        </fieldset>
      </div>

      {isHost ? (
        <Button className="py-3 text-2xl" disabled={disabled} onClick={() => void send((ack) => socket.emit('lobby:start', ack))}>
          Entrer dans le donjon
        </Button>
      ) : (
        <p className="text-center font-semibold text-parchment/70">En attente du lancement par l'hôte…</p>
      )}
      <ErrorMessage error={error} />
    </section>
  );
}

function TeamBox({
  title,
  showCount,
  team,
  players,
  me,
  canJoin,
  onJoin,
}: {
  title: string;
  /** Affiche « 1/5 » à côté du titre (inutile en solo). */
  showCount: boolean;
  team: TeamId;
  players: LobbyPlayer[];
  me: LobbyPlayer | undefined;
  canJoin: boolean;
  onJoin: () => void;
}) {
  return (
    <div className={`border-[3px] border-ink p-4 ${team === 1 ? 'bg-blood-700/30' : 'bg-stone-950/50'}`}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xl font-semibold text-gold-400">
          {title}{' '}
          {showCount && (
            <span className="text-parchment/60">
              {players.length}/{MAX_TEAM_SIZE}
            </span>
          )}
        </h3>
        {canJoin && players.length < MAX_TEAM_SIZE && (
          <Button variant="secondary" className="px-3 py-1 text-base" onClick={onJoin}>
            Rejoindre
          </Button>
        )}
      </div>
      <ul className="mt-3 flex flex-wrap items-end gap-4">
        {players.map((p) => (
          <li key={p.id} className="flex w-24 flex-col items-center gap-1 text-center">
            <Sprite id={p.hero} height={64} />
            <span className={`flex items-center gap-1.5 font-semibold ${p === me ? 'text-gold-300' : ''}`}>
              <span className={`h-2 w-2 shrink-0 ${p.connected ? 'bg-emerald-400' : 'bg-parchment/40'}`} />
              <span className="truncate">{p.name}</span>
            </span>
            <span className="h-4 text-xs text-parchment/60">{[p.isHost && 'hôte', p === me && 'vous'].filter(Boolean).join(' · ')}</span>
          </li>
        ))}
        {players.length === 0 && <li className="py-6 text-parchment/50">Personne pour l'instant…</li>}
      </ul>
    </div>
  );
}

function CodeToShare({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Presse-papiers refusé par le navigateur : le code reste lisible à l'écran.
    }
  }

  return (
    <div>
      <p className="font-semibold text-parchment/70">Code du salon : donnez-le à vos compagnons</p>
      <div className="mt-1 flex items-center gap-3">
        <p className="title-gothic text-7xl tracking-[0.2em]">{code}</p>
        <Button variant="secondary" className="text-base" onClick={() => void copy()}>
          {copied ? 'Copié !' : 'Copier'}
        </Button>
      </div>
    </div>
  );
}
