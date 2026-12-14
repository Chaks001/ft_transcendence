import { useState } from 'react';
import {
  CATEGORIES,
  DIFFICULTIES,
  GAME_LENGTHS,
  HEROES,
  HERO_NAMES,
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

  const changeSettings = (patch: Partial<LobbySettings>) => void send((ack) => socket.emit('lobby:setSettings', { ...settings, ...patch }, ack));

  function toggleCategory(id: (typeof CATEGORIES)[number]['id']) {
    const categories = settings.categories.includes(id) ? settings.categories.filter((c) => c !== id) : [...settings.categories, id];
    changeSettings({ categories });
  }

  return (
    <section className="panel flex w-full max-w-6xl flex-col gap-6 p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        {lobby.solo ? <h2 className="title-gothic text-6xl">Aventure en solo</h2> : <CodeToShare code={lobby.code} />}
        <Button variant="danger" onClick={() => socket.emit('lobby:leave')}>
          Quitter
        </Button>
      </div>

      {/* Les groupes */}
      <div className={`grid gap-5 ${race ? 'lg:grid-cols-2' : ''}`}>
        {((race ? [0, 1] : [0]) as TeamId[]).map((team) => (
          <TeamBox
            key={team}
            title={race ? TEAM_NAMES[team] : 'Le groupe'}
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
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {HEROES.map((hero) => {
              const chosen = me.hero === hero;
              return (
                <button
                  key={hero}
                  type="button"
                  disabled={disabled}
                  aria-pressed={chosen}
                  onClick={() => !chosen && void send((ack) => socket.emit('lobby:setHero', hero, ack))}
                  className={`flex flex-col items-center gap-2 border-[3px] border-ink px-2 pt-3 pb-2 shadow-[0_4px_0_var(--color-ink)] transition-colors ${chosen ? 'bg-gold-500/30 ring-4 ring-gold-400' : 'bg-stone-900 hover:bg-stone-700'}`}
                >
                  <Sprite id={hero} height={76} />
                  <span className="font-semibold">{HERO_NAMES[hero]}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Réglages (l'hôte seul peut les changer) */}
      <div className="grid gap-4 border-[3px] border-ink bg-stone-950/60 p-4 sm:grid-cols-2 xl:grid-cols-4">
        <fieldset disabled={disabled || !isHost || lobby.solo} className="flex flex-col gap-2">
          <legend className="mb-2 font-semibold text-gold-400">Mode</legend>
          {(['coop', 'race'] as Mode[]).map((mode) => (
            <label key={mode} className={`flex cursor-pointer items-start gap-2 ${lobby.solo && mode === 'race' ? 'opacity-50' : ''}`}>
              <input type="radio" name="mode" checked={settings.mode === mode} onChange={() => changeSettings({ mode })} className="mt-1 accent-gold-400" />
              <span>
                <span className="font-semibold">{MODE_NAMES[mode]}</span>
                <span className="block text-sm text-parchment/70">{MODE_TEXT[mode]}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <fieldset disabled={disabled || !isHost} className="flex flex-col gap-2">
          <legend className="mb-2 font-semibold text-gold-400">Longueur</legend>
          {(Object.keys(GAME_LENGTHS) as GameLength[]).map((length) => (
            <label key={length} className="flex cursor-pointer items-start gap-2">
              <input type="radio" name="length" checked={settings.length === length} onChange={() => changeSettings({ length })} className="mt-1 accent-gold-400" />
              <span>
                <span className="font-semibold">{GAME_LENGTHS[length].name}</span>
                <span className="block text-sm text-parchment/70">{GAME_LENGTHS[length].description}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <fieldset disabled={disabled || !isHost} className="flex flex-col gap-2">
          <legend className="mb-2 font-semibold text-gold-400">Catégories</legend>
          {CATEGORIES.map(({ id, name }) => (
            <label key={id} className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" name="categories" value={id} checked={settings.categories.includes(id)} onChange={() => toggleCategory(id)} className="accent-gold-400" />
              {name}
            </label>
          ))}
        </fieldset>
        <fieldset disabled={disabled || !isHost} className="flex flex-col gap-2">
          <legend className="mb-2 font-semibold text-gold-400">Difficulté</legend>
          {DIFFICULTIES.map(({ id, name }) => (
            <label key={id} className="flex cursor-pointer items-center gap-2">
              <input type="radio" name="difficulty" checked={settings.difficulty === id} onChange={() => changeSettings({ difficulty: id })} className="accent-gold-400" />
              {name}
            </label>
          ))}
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
  team,
  players,
  me,
  canJoin,
  onJoin,
}: {
  title: string;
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
          {title} <span className="text-parchment/60">{players.length}/{MAX_TEAM_SIZE}</span>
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
