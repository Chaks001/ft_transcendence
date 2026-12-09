// La connexion au serveur : une seule pour toute l'application. Ce que le serveur envoie est rangé dans le store.

import { io, type Socket } from 'socket.io-client';
import type { Ack, ClientToServerEvents, LobbyState, ServerToClientEvents } from '@quiz/shared';
import { claimSessionToken } from './session';
import { getState, setState } from './store';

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
  socket.on('game:state', (game) => setState({ game, gameReceivedAt: performance.now() }));
  socket.on('game:over', (result) => {
    // Le serveur renvoie le résultat à chaque reconnexion : on ne le montre qu'une fois par partie.
    const { gameNumber } = getState().lobby ?? { gameNumber: 0 };
    if (gameNumber === shownResult) return;
    shownResult = gameNumber;
    setState({ result, game: null });
  });

  setInterval(() => {
    if (!socket.connected) return;
    const sentAt = performance.now();
    socket.emit('client:ping', () => setState({ ping: Math.round(performance.now() - sentAt) }));
  }, PING_INTERVAL_MS);

  socket.auth = { token: await claimSessionToken() };
  socket.connect();
}

/** Partie dont le résultat a déjà été montré (0 : aucune). */
let shownResult = 0;

function onLobbyState(lobby: LobbyState | null) {
  const before = getState().lobby;
  // On compare les numéros : une nouvelle partie a pu être lancée pendant une coupure.
  const starts = lobby?.status === 'playing' && lobby.gameNumber !== before?.gameNumber;
  if (!lobby || starts) {
    setState({ lobby, game: null, result: null });
    shownResult = 0;
  } else setState({ lobby });
}

/** Reprend ici la session qu'un autre onglet a prise. */
export function resumeHere() {
  setState({ kicked: false });
  socket.connect();
}

/** Ferme l'écran de résultat. */
export function closeResult() {
  setState({ result: null });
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
