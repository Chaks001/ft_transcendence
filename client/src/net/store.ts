// État global du client, alimenté par le serveur (net/socket.ts).
// Un petit store maison : React s'y abonne avec `useStore`, et Phaser le lit directement avec `getState`.

import { useSyncExternalStore } from 'react';
import type { GameEvent, GameResult, LobbyState, Snapshot } from '@quiz/shared';

/** Temps d'affichage d'un message de la partie. */
const FEED_MS = 6000;
const FEED_LENGTH = 6;

export interface ClientState {
  connected: boolean;
  /** Temps d'aller-retour avec le serveur, en ms. */
  ping: number | null;
  /** Vrai si cette session a été reprise par un autre onglet. */
  kicked: boolean;
  playerId: string | null;
  lobby: LobbyState | null;

  /** Dernier état de la partie reçu du serveur. */
  snapshot: Snapshot | null;
  /** Derniers événements de la partie. */
  feed: (GameEvent & { id: number })[];
  result: GameResult | null;
  /** Vrai pendant la cinématique de fin : le jeu reste affiché avant l'écran de résultat. */
  ending: boolean;

  /** Carte jouée en attente d'une salle cible (à choisir sur le plan) : sa place dans la main. */
  targetingCard: number | null;
  /** Salle où se trouve le joueur, et actions possibles à cet endroit (écrites par la scène Phaser). */
  roomName: string;
  hint: string;
}

let state: ClientState = {
  connected: false,
  ping: null,
  kicked: false,
  playerId: null,
  lobby: null,
  snapshot: null,
  feed: [],
  result: null,
  ending: false,
  targetingCard: null,
  roomName: '',
  hint: '',
};

const listeners = new Set<() => void>();

export function getState(): ClientState {
  return state;
}

export function setState(patch: Partial<ClientState>) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Hook React : le composant se redessine seulement quand la partie choisie de l'état change.
 * Le sélecteur doit renvoyer une valeur déjà présente dans l'état (ou un nombre, un texte…), pas un nouvel objet.
 */
export function useStore<T>(selector: (s: ClientState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

let nextFeedId = 1;

/** Ajoute un message de la partie, retiré au bout de quelques secondes. */
export function pushFeed(event: GameEvent) {
  const item = { ...event, id: nextFeedId++ };
  setState({ feed: [...state.feed, item].slice(-FEED_LENGTH) });
  setTimeout(() => setState({ feed: state.feed.filter((other) => other !== item) }), FEED_MS);
}

// En développement seulement : accès au store depuis la console pour déboguer.
if (import.meta.env.DEV) Object.assign(window, { __store: { getState, setState } });
