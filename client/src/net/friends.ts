// Amis : appels à l'API /api/friends et /api/players, et petit store pour React (comme net/account.ts).
// La liste est rechargée à chaque connexion au serveur (donc après une connexion ou une déconnexion du compte)
// et à chaque avis « friends:changed » : demande reçue, demande acceptée, ami connecté ou déconnecté.

import { useSyncExternalStore } from 'react';
import type { FriendsList, FriendsReply, PlayerReply } from '@quiz/shared';
import { loadAccount, myId } from './account';
import { socket } from './socket';

/** Amis et demandes du compte connecté ; null pour un invité (ou avant la première réponse). */
let list: FriendsList | null = null;
/** Le dernier chargement n'a pas eu de réponse (réseau, serveur) : l'écran propose de réessayer. */
let failed = false;
const listeners = new Set<() => void>();

function setList(next: FriendsList | null, didFail = false) {
  list = next;
  failed = didFail;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useFriendsFailed(): boolean {
  return useSyncExternalStore(subscribe, () => failed);
}

export function useFriends(): FriendsList | null {
  return useSyncExternalStore(subscribe, () => list);
}

/** Branche les avis du serveur. Appelé une fois, au démarrage. */
export function startFriends() {
  socket.on('connect', () => void loadFriends());
  socket.on('friends:changed', () => void loadFriends());
}

/** Numéro du dernier chargement demandé : une réponse plus ancienne, arrivée en retard, est ignorée. */
let latest = 0;

export async function loadFriends() {
  const mine = ++latest;
  const reply = await call('/api/friends');
  if (mine !== latest) return;
  // Pas de réponse : on garde la liste déjà reçue, s'il y en a une. Avant, « Chargement… » restait affiché sans fin.
  if (reply === null) return setList(list, true);
  // Refus : le visiteur n'est pas connecté. S'il croit l'être (session fermée ailleurs, ou expirée), son compte est relu.
  if (!reply.ok && myId() !== null) void loadAccount();
  setList(reply.ok ? reply.friends : null);
}

// ---------- Actions (chacune renvoie le message d'erreur à afficher, ou null) ----------

export const sendRequest = (username: string) => act('/api/friends', 'POST', { username });
/** Comme sendRequest, mais dit aussi si vous êtes devenus amis : si ce joueur nous avait déjà demandé, le serveur accepte tout de suite. */
export async function addFriend(username: string): Promise<{ problem: string | null; nowFriends: boolean }> {
  const reply = await send('/api/friends', 'POST', { username });
  if (typeof reply === 'string') return { problem: reply, nowFriends: false };
  // La réponse donne la liste à jour (pseudo sans tenir compte des majuscules, comme le serveur).
  const key = username.toLowerCase();
  return { problem: null, nowFriends: reply.friends.some((f) => f.username.toLowerCase() === key) };
}
export const acceptRequest = (userId: number) => act(`/api/friends/${userId}/accept`, 'POST');
/** Retire un ami, refuse sa demande ou annule la nôtre. */
export const removeFriend = (userId: number) => act(`/api/friends/${userId}`, 'DELETE');
export const blockPlayer = (userId: number) => act(`/api/friends/${userId}/block`, 'POST');
/** Question posée avant de bloquer (chat et profil : le même texte). */
export const blockQuestion = (username: string) =>
  `Bloquer ${username} ? Vous ne serez plus amis, et il ne pourra plus vous écrire ni vous redemander.`;
export const unblockPlayer = (userId: number) => act(`/api/friends/${userId}/block`, 'DELETE');

async function act(path: string, method: string, body?: object): Promise<string | null> {
  const reply = await send(path, method, body);
  return typeof reply === 'string' ? reply : null;
}

/** Envoie une action. Renvoie la liste à jour, ou le message d'erreur à afficher. */
async function send(path: string, method: string, body?: object): Promise<FriendsList | string> {
  const init: RequestInit = { method };
  if (body) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body);
  }
  // Une action compte comme le chargement le plus récent : un rechargement en cours ne l'écrasera pas.
  const mine = ++latest;
  const reply = await call(path, init);
  // Échec : un rechargement en cours a pu être ignoré à cause de cette action (latest) ; on recharge, sinon la liste
  // pouvait rester périmée (une demande annulée entre-temps restait affichée).
  if (reply === null || !reply.ok) {
    if (mine === latest) void loadFriends();
    return reply === null ? 'Le serveur ne répond pas.' : reply.error;
  }
  if (mine === latest) setList(reply.friends);
  return reply.friends;
}

/** Appel à l'API des amis. null : pas de réponse (réseau, serveur en panne). */
async function call(path: string, init?: RequestInit): Promise<FriendsReply | null> {
  try {
    const response = await fetch(path, init);
    return response.ok ? ((await response.json()) as FriendsReply) : null;
  } catch {
    return null;
  }
}

// ---------- Profil public ----------

export async function fetchPlayer(userId: number): Promise<PlayerReply> {
  const failed = { ok: false, error: 'Impossible de charger ce profil. Réessayez dans un moment.' } as const;
  try {
    const response = await fetch(`/api/players/${userId}`);
    return response.ok ? ((await response.json()) as PlayerReply) : failed;
  } catch {
    return failed;
  }
}
