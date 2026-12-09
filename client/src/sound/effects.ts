// Les bruitages : fichiers sonores courts (packs Kenney, CC0, voir public/assets/audio), et sons fabriqués
// avec la Web Audio API (sirène, battements de cœur, bruits de pas).

import type { GameEventKind } from '@quiz/shared';
import { audio } from './context';

const SAMPLES = {
  ambience: 'ambience.ogg',
  card: 'card.ogg',
  caught: 'caught.ogg',
  click: 'click.ogg',
  computer: 'computer.ogg',
  doorLock: 'door-lock.ogg',
  elevator: 'elevator.ogg',
  eliminated: 'eliminated.mp3',
  error: 'error.ogg',
  escaped: 'escaped.mp3',
  hover: 'hover.ogg',
  lightsOut: 'lights-out.mp3',
  rescued: 'rescued.mp3',
  select: 'select.ogg',
  shuttle: 'shuttle.ogg',
  shuttleReady: 'shuttle-ready.ogg',
  taskDone: 'task-done.ogg',
  trap: 'trap.ogg',
  victory: 'victory.ogg',
};
type SampleName = keyof typeof SAMPLES;

/** Bruitages de chaque événement de la partie, avec leur volume. */
const EVENT_SOUNDS: Record<GameEventKind, [SampleName, number][]> = {
  taskDone: [['taskDone', 0.6]],
  shuttleUnlocked: [['shuttleReady', 0.45], ['select', 0.6]],
  caught: [['caught', 0.8]],
  eliminated: [['caught', 0.8], ['eliminated', 0.5]],
  rescued: [['rescued', 0.5]],
  escaped: [['escaped', 0.5]],
  trapped: [['trap', 0.8]],
  checkMissed: [['trap', 0.8]],
  lightsOut: [['lightsOut', 0.6]],
  doorLocked: [['doorLock', 0.7]],
  cardGained: [['card', 0.6]],
  alarm: [], // La sirène est fabriquée, voir plus bas.
  info: [],
};

const loaded = new Map<SampleName, Promise<AudioBuffer | null>>();

/** Charge un bruitage, une seule fois. Renvoie null en cas d'échec : le jeu continue sans lui. */
export function loadSample(name: SampleName, context: AudioContext): Promise<AudioBuffer | null> {
  let sample = loaded.get(name);
  if (!sample) {
    sample = fetch(`/assets/audio/${SAMPLES[name]}`)
      .then((response) => response.arrayBuffer())
      .then((data) => context.decodeAudioData(data))
      .catch(() => {
        loaded.delete(name); // On réessaiera la prochaine fois.
        return null;
      });
    loaded.set(name, sample);
  }
  return sample;
}

/** Charge tous les bruitages d'avance, pour qu'ils partent sans retard pendant la partie. */
export function preloadSamples(context: AudioContext) {
  for (const name of Object.keys(SAMPLES) as SampleName[]) void loadSample(name, context);
}

/** `rate` change la vitesse, donc la hauteur du son. */
export function playSample(name: SampleName, volume: number, rate = 1) {
  const out = audio();
  if (!out) return;
  const { context, master } = out;
  void loadSample(name, context).then((buffer) => {
    if (!buffer) return;
    const source = new AudioBufferSourceNode(context, { buffer, playbackRate: rate });
    source.connect(new GainNode(context, { gain: volume })).connect(master);
    source.start();
  });
}

export function playEventSound(kind: GameEventKind) {
  for (const [name, volume] of EVENT_SOUNDS[kind]) playSample(name, volume);
  if (kind === 'alarm') playSiren();
}

/** Joue une suite de notes : [fréquence en Hz, durée en secondes]. */
export function playTones(notes: [number, number][], type: OscillatorType, volume: number) {
  const out = audio();
  if (!out) return;
  const { context, master } = out;
  let start = context.currentTime;
  for (const [frequency, duration] of notes) {
    const note = new OscillatorNode(context, { type, frequency });
    const gain = new GainNode(context);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    note.connect(gain).connect(master);
    note.start(start);
    note.stop(start + duration);
    start += duration * 0.9;
  }
}

/** Sirène : deux tons qui alternent trois fois. */
export function playSiren() {
  playTones([880, 620, 880, 620, 880, 620].map((frequency) => [frequency, 0.22]), 'square', 0.035);
}

/** Bref souffle qui s'éteint, d'où sont tirés les bruits de pas. */
let puff: AudioBuffer | null = null;

function createPuff(context: AudioContext): AudioBuffer {
  const length = Math.floor(context.sampleRate * 0.12);
  const buffer = new AudioBuffer({ length, sampleRate: context.sampleRate });
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  return buffer;
}

/** Un pas : lourd et grave pour le monstre, léger pour un survivant. */
export function playStep(heavy: boolean, volume: number) {
  const out = audio();
  if (!out || volume <= 0) return;
  const { context, master } = out;
  puff ??= createPuff(context);
  const source = new AudioBufferSourceNode(context, { buffer: puff, playbackRate: (heavy ? 0.55 : 1.1) + Math.random() * 0.15 });
  source
    .connect(new BiquadFilterNode(context, { type: 'lowpass', frequency: heavy ? 380 : 1400 }))
    .connect(new GainNode(context, { gain: volume }))
    .connect(master);
  source.start();
}
