// La base du son : un seul contexte audio pour toute l'application, et un volume général pour couper le son d'un coup.

import { readStored, writeStored } from '../storage';

const MUTED_KEY = 'quiz-muet';

interface Output {
  context: AudioContext;
  /** Volume général : tout le son passe par ce nœud. */
  master: GainNode;
}

let output: Output | null = null;
let muted = readStored(MUTED_KEY) === '1';

/** Sortie audio, ou null avant le premier geste du joueur : le navigateur interdit tout son jusque-là. */
export function audio(): Output | null {
  if (!navigator.userActivation.hasBeenActive) return null;
  if (!output) {
    const context = new AudioContext();
    const master = new GainNode(context, { gain: muted ? 0 : 1 });
    master.connect(context.destination);
    output = { context, master };
  }
  if (output.context.state === 'suspended') void output.context.resume();
  return output;
}

/** Appelle `start` au premier geste du joueur, pour les sons demandés trop tôt. */
export function onFirstGesture(start: () => void) {
  const gestures = ['pointerdown', 'pointerup', 'keydown'];
  const listener = () => {
    // Toucher l'écran ou appuyer sur Échap ne suffit pas toujours : on attend un geste que le navigateur accepte.
    if (!navigator.userActivation.hasBeenActive) return;
    for (const gesture of gestures) window.removeEventListener(gesture, listener);
    start();
  };
  for (const gesture of gestures) window.addEventListener(gesture, listener);
}

/** Fondu depuis le volume actuel. On le lit avant d'annuler le fondu en cours : Firefox le fausse ensuite. */
export function fade({ gain, context }: GainNode, volume: number, seconds: number) {
  const now = context.currentTime;
  const current = gain.value;
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(current, now);
  gain.linearRampToValueAtTime(volume, now + seconds);
}

const buffers = new Map<string, Promise<AudioBuffer | null>>();

/** Charge et décode un fichier son, une seule fois. Renvoie null en cas d'échec : le jeu continue sans lui. */
export function loadBuffer(url: string, context: AudioContext): Promise<AudioBuffer | null> {
  let buffer = buffers.get(url);
  if (!buffer) {
    buffer = fetch(url)
      .then((response) => response.arrayBuffer())
      .then((data) => context.decodeAudioData(data))
      .catch(() => {
        buffers.delete(url); // On réessaiera la prochaine fois.
        return null;
      });
    buffers.set(url, buffer);
  }
  return buffer;
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(value: boolean) {
  muted = value;
  if (output) output.master.gain.value = value ? 0 : 1;
  writeStored(MUTED_KEY, value ? '1' : '0');
}
