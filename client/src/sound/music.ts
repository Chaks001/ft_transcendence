// La musique : une boucle à la fois, avec un fondu quand elle change (accueil, couloir, boss, victoire).
// Morceaux CC0, voir CREDITS.md. Elle passe par le volume général : « Son coupé » la coupe aussi.

import { readStored, writeStored } from '../storage';
import { audio, fade, onFirstGesture } from './context';

const TRACKS = {
  menu: { file: 'menu.ogg', loop: true },
  corridor: { file: 'corridor.ogg', loop: true },
  boss: { file: 'boss.ogg', loop: true },
  victory: { file: 'victory.ogg', loop: false },
};
export type Track = keyof typeof TRACKS;

const MUSIC_OFF_KEY = 'quiz-musique-coupee';
/** Assez bas pour lire les questions tranquillement. */
const VOLUME = 0.3;
const FADE_SECONDS = 1.2;

interface Playing {
  track: Track;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

let musicOff = readStored(MUSIC_OFF_KEY) === '1';
let wanted: Track | null = null;
let playing: Playing | null = null;
let musicBus: GainNode | null = null;
let waitingForGesture = false;
const loaded = new Map<Track, Promise<AudioBuffer | null>>();

function load(track: Track, context: AudioContext): Promise<AudioBuffer | null> {
  let buffer = loaded.get(track);
  if (!buffer) {
    buffer = fetch(`/assets/music/${TRACKS[track].file}`)
      .then((response) => response.arrayBuffer())
      .then((data) => context.decodeAudioData(data))
      .catch(() => {
        loaded.delete(track); // On réessaiera au prochain changement.
        return null;
      });
    loaded.set(track, buffer);
  }
  return buffer;
}

/** Choisit la musique à jouer (null : silence). Ne fait rien si c'est déjà celle-là. */
export function setMusic(track: Track | null) {
  if (track === wanted) return;
  wanted = track;
  update();
}

function update() {
  const out = audio();
  if (!out) {
    // Le navigateur interdit le son avant le premier geste du joueur : on attend ce geste.
    if (!waitingForGesture) {
      waitingForGesture = true;
      onFirstGesture(() => {
        waitingForGesture = false;
        update();
      });
    }
    return;
  }
  const { context, master } = out;
  if (!musicBus) {
    musicBus = new GainNode(context, { gain: musicOff ? 0 : VOLUME });
    musicBus.connect(master);
  }
  if (playing?.track === wanted) return;

  // L'ancienne musique s'éteint doucement.
  if (playing) {
    const old = playing;
    fade(old.gain, 0, FADE_SECONDS);
    old.source.stop(context.currentTime + FADE_SECONDS);
    playing = null;
  }
  const track = wanted;
  if (!track) return;
  const bus = musicBus;
  void load(track, context).then((buffer) => {
    // Le joueur a pu changer d'écran pendant le chargement.
    if (!buffer || wanted !== track || playing) return;
    const source = new AudioBufferSourceNode(context, { buffer, loop: TRACKS[track].loop });
    const gain = new GainNode(context, { gain: 0 });
    source.connect(gain).connect(bus);
    source.start();
    fade(gain, 1, FADE_SECONDS);
    playing = { track, source, gain };
    source.onended = () => {
      if (playing?.source === source) playing = null;
    };
  });
}

export function isMusicOff(): boolean {
  return musicOff;
}

export function setMusicOff(value: boolean) {
  musicOff = value;
  writeStored(MUSIC_OFF_KEY, value ? '1' : '0');
  if (musicBus) fade(musicBus, value ? 0 : VOLUME, 0.3);
}

// Pour les tests à la main dans la console (développement seulement).
if (import.meta.env.DEV) {
  (window as unknown as { __music: () => object }).__music = () => ({
    wanted,
    playing: playing?.track ?? null,
    musicOff,
    context: audio()?.context.state ?? 'pas encore',
  });
}
