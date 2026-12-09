// La connexion au serveur : une seule pour toute l'application. Ce que le serveur envoie est rangé dans le store.

import { io, type Socket } from 'socket.io-client';
import type { Ack, ClientToServerEvents, LobbyState, ServerToClientEvents } from '@quiz/shared';
import { playEventSound } from '../sound';
import { claimSessionToken } from './session';
import { getState, pushFeed, setState } from './store';

/** Durée de la cinématique de fin (game/ending.ts), avant l'écran de résultat. */
const ENDING_MS = 5600;
const PING_INTERVAL_MS = 2000;
const REPLY_TIMEOUT_MS = 5000;

// Sans URL, Socket.IO se connecte à la même origine que la page (nginx, ou le proxy Vite en développement).
export const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io({ autoConnect: false });

/** Branche les événements du serveur sur le store, puis se connecte. Appelé une fois, au démarrage. */
export async function startConnection() {
  socket.on('connect', () => setState({ connected: true, kicked: false }));
  // « io server disconnect » : le serveur nous a écartés, car cette session vient d'être ouverte ailleurs.
  socket.on('disconnect', (reason) => setState({ connected: false, ping: null, kicked: reason === 'io server disconnect' }));
  socket.on('server:welcome', ({ playerId }) => setState({ playerId }));
  socket.on('lobby:state', onLobbyState);
  socket.on('game:snapshot', (snapshot) => setState({ snapshot }));
  socket.on('game:event', (event) => {
    pushFeed(event);
    playEventSound(event.kind);
  });
  socket.on('game:over', (result) => {
    // Le serveur renvoie le résultat à chaque reconnexion : on ne le montre qu'une fois.
    const { gameNumber } = getState().lobby!;
    if (gameNumber === finishedGame) return;
    finishedGame = gameNumber;
    // Le jeu reste affiché pendant la cinématique de fin, puis l'écran de résultat apparaît.
    // Sans partie à l'écran (page rechargée après la fin), on passe directement au résultat.
    const ending = getState().snapshot !== null;
    setState({ result, ending });
    if (ending) endingTimer = setTimeout(() => setState({ ending: false, snapshot: null }), ENDING_MS);
  });

  setInterval(() => {
    if (!socket.connected) return;
    const sentAt = performance.now();
    socket.emit('client:ping', () => setState({ ping: Math.round(performance.now() - sentAt) }));
  }, PING_INTERVAL_MS);

  socket.auth = { token: await claimSessionToken() };
  socket.connect();
}

let endingTimer: ReturnType<typeof setTimeout> | undefined;
/** Partie dont le résultat est déjà arrivé (0 : aucune). */
let finishedGame = 0;

function onLobbyState(lobby: LobbyState | null) {
  const { lobby: before, ending } = getState();
  // On compare les numéros : la revanche a pu être lancée pendant une coupure.
  const starts = lobby?.status === 'playing' && lobby.gameNumber !== before?.gameNumber;
  if (!lobby || starts) {
    // Retour au menu, ou nouvelle partie : on oublie la précédente, même pendant sa cinématique de fin.
    clearTimeout(endingTimer);
    finishedGame = 0;
    setState({ lobby, snapshot: null, targetingCard: null, result: null, ending: false, feed: [] });
  } else if (lobby.status === 'playing' || ending) {
    setState({ lobby });
  } else {
    setState({ lobby, snapshot: null, targetingCard: null });
  }
}

/** Reprend ici la session qu'un autre onglet a prise. */
export function resumeHere() {
  setState({ kicked: false });
  socket.connect();
}

/** Envoie une demande au serveur. Renvoie le message d'erreur à afficher, ou null si elle est acceptée. */
export function request(send: (ack: Ack) => void): Promise<string | null> {
  // Hors ligne, Socket.IO garderait la demande et l'enverrait au retour, quand le joueur n'y pense plus.
  if (!socket.connected) return Promise.resolve('Connexion au serveur perdue.');
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve('Le serveur ne répond pas.'), REPLY_TIMEOUT_MS);
    send((reply) => {
      clearTimeout(timer);
      resolve(reply.ok ? null : reply.error);
    });
  });
}
