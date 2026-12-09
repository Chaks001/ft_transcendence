// Les bruitages : quelques fichiers courts (interface, CC0, voir public/assets/audio) et des sons fabriqués
// avec la Web Audio API (coups d'épée, monstre qui frappe, soin de l'ange, tic-tac).

import { audio } from './context';

const SAMPLES = {
  click: 'click.ogg',
  error: 'error.ogg',
  hover: 'hover.ogg',
  select: 'select.ogg',
  victory: 'victory.ogg',
};
type SampleName = keyof typeof SAMPLES;

const loaded = new Map<SampleName, Promise<AudioBuffer | null>>();

/** Charge un bruitage, une seule fois. Renvoie null en cas d'échec : le jeu continue sans lui. */
function loadSample(name: SampleName, context: AudioContext): Promise<AudioBuffer | null> {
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

/** Joue une suite de notes : [fréquence en Hz, durée en secondes]. */
function playTones(notes: [number, number][], type: OscillatorType, volume: number, delay = 0) {
  const out = audio();
  if (!out) return;
  const { context, master } = out;
  let start = context.currentTime + delay;
  for (const [frequency, duration] of notes) {
    const note = new OscillatorNode(context, { type, frequency });
    const gain = new GainNode(context);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    note.connect(gain).connect(master);
    note.start(start);
    note.stop(start + duration);
    start += duration * 0.85;
  }
}

let noise: AudioBuffer | null = null;

/** Souffle bref et filtré : la base des coups. */
function playNoise(volume: number, seconds: number, filter: BiquadFilterOptions, delay = 0) {
  const out = audio();
  if (!out) return;
  const { context, master } = out;
  if (!noise) {
    noise = new AudioBuffer({ length: context.sampleRate, sampleRate: context.sampleRate });
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const start = context.currentTime + delay;
  const source = new AudioBufferSourceNode(context, { buffer: noise });
  const gain = new GainNode(context);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  source.connect(new BiquadFilterNode(context, filter)).connect(gain).connect(master);
  source.start(start, Math.random() * 0.5, seconds);
}

/** Coup d'épée : sifflement, puis impact métallique. */
export function playSlash(delay = 0) {
  playNoise(0.25, 0.18, { type: 'bandpass', frequency: 3200, Q: 1.2 }, delay);
  playTones([[880 + Math.random() * 200, 0.25]], 'triangle', 0.06, delay + 0.08);
}

/** Le monstre frappe : choc sourd. */
export function playHurt(delay = 0) {
  playNoise(0.5, 0.3, { type: 'lowpass', frequency: 500 }, delay);
  playTones([[110, 0.25], [70, 0.3]], 'square', 0.05, delay);
}

export function playMonsterDeath() {
  playTones([[300, 0.15], [220, 0.15], [150, 0.2], [90, 0.4]], 'sawtooth', 0.04);
}

export function playGoodAnswer() {
  playTones([[523, 0.12], [784, 0.25]], 'square', 0.05);
}

export function playBadAnswer() {
  playTones([[330, 0.15], [233, 0.35]], 'square', 0.05);
}

/** Apparition de l'ange, et son soin : arpège scintillant. */
export function playAngel() {
  playTones([[784, 0.18], [988, 0.18], [1175, 0.18], [1568, 0.5]], 'sine', 0.07);
}

/** Tic-tac des dernières secondes. */
export function playTick(urgent: boolean) {
  playTones([[urgent ? 1200 : 900, 0.05]], 'square', urgent ? 0.04 : 0.02);
}

export function playDefeat() {
  playTones([[392, 0.3], [349, 0.3], [311, 0.3], [262, 0.8]], 'triangle', 0.08);
}
