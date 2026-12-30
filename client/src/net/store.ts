// État global du client, alimenté par le serveur (net/socket.ts).
// Un petit store maison : React s'y abonne avec `useStore`, et Phaser le lit directement avec `getState` / `subscribe`.

import { useSyncExternalStore } from 'react';
import type { GameResult, GameView, LobbyState } from '@quiz/shared';

export interface ClientState {
  connected: boolean;
  /** Temps d'aller-retour avec le serveur, en ms. */
  ping: number | null;
  /** Vrai si cette session a été reprise par un autre onglet. */
  kicked: boolean;
  playerId: string | null;
  lobby: LobbyState | null;
  /** Dernier état de la partie reçu, et le moment de sa réception (pour décompter le temps restant). */
  game: GameView | null;
  gameReceivedAt: number;
  result: GameResult | null;
}

let state: ClientState = {
  connected: false,
  ping: null,
  kicked: false,
  playerId: null,
  lobby: null,
  game: null,
  gameReceivedAt: 0,
  result: null,
};

const listeners = new Set<() => void>();

export function getState(): ClientState {
  return state;
}

export function setState(patch: Partial<ClientState>) {
  state = { ...state, ...patch };
  for (const listener of listeners) {
    // Un abonné qui plante (la scène Phaser, par exemple) ne prive pas les suivants (React) du nouvel état.
    // L'erreur reste visible dans la console (reportError), elle n'est pas cachée.
    try {
      listener();
    } catch (error) {
      reportError(error);
    }
  }
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Hook React : le composant se redessine seulement quand la partie choisie de l'état change.
 * Le sélecteur doit renvoyer une valeur déjà présente dans l'état (ou un nombre, un texte…), pas un nouvel objet.
 */
/** Le groupe du joueur a-t-il gagné la partie terminée ? */
export function hasWon(result: GameResult, playerId: string | null): boolean {
  return result.winner === result.players.find((p) => p.id === playerId)?.team;
}

export function useStore<T>(selector: (s: ClientState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

/** Vrai dans une aventure en solo : les textes parlent alors au joueur, pas à « un groupe ». */
export function useSolo(): boolean {
  return useStore((s) => s.lobby?.solo ?? false);
}

// En développement seulement : accès au store depuis la console pour déboguer.
if (import.meta.env.DEV) Object.assign(window, { __store: { getState, setState } });
