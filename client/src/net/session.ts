// Jeton de session de cet onglet : il permet de retrouver sa partie après un rechargement ou une coupure.
// Il est gardé dans sessionStorage (et non localStorage) pour que deux onglets soient deux joueurs.

import { readStored, writeStored } from '../storage';

const KEY = 'evasion-session';
/** Temps laissé aux autres onglets pour répondre. */
const ANSWER_MS = 200;

type TabMessage = { type: 'question' | 'pris'; token: string };

/** Canal entre les onglets, ou null si le navigateur le refuse (cookies et données de sites bloqués). */
function openChannel(): BroadcastChannel | null {
  try {
    return new BroadcastChannel('evasion-sessions');
  } catch {
    return null;
  }
}

/**
 * Jeton retrouvé ou créé, et propre à cet onglet. « Dupliquer l'onglet » copie aussi sessionStorage, donc le jeton :
 * les deux onglets se voleraient la même partie. On demande donc aux autres onglets si le jeton est déjà pris ;
 * si oui, cet onglet en crée un nouveau, et devient un nouveau joueur.
 */
export async function claimSessionToken(): Promise<string> {
  let token = readStored(KEY, 'sessionStorage') ?? crypto.randomUUID();
  const otherTabs = openChannel();
  if (!otherTabs) return token;
  otherTabs.onmessage = ({ data }: MessageEvent<TabMessage>) => {
    if (data.type === 'pris' && data.token === token) token = crypto.randomUUID();
  };
  otherTabs.postMessage({ type: 'question', token } satisfies TabMessage);
  await new Promise((resolve) => setTimeout(resolve, ANSWER_MS));

  writeStored(KEY, token, 'sessionStorage');
  otherTabs.onmessage = ({ data }: MessageEvent<TabMessage>) => {
    if (data.type === 'question' && data.token === token) otherTabs.postMessage({ type: 'pris', token } satisfies TabMessage);
  };
  return token;
}
