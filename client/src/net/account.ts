// Compte du joueur : appels à l'API /api/auth et /api/users, et petit store pour React.
// Le compte est facultatif : un invité joue avec un simple pseudo. Le cookie de session est géré par le navigateur.

import { useSyncExternalStore } from 'react';
import type { AccountReply, AuthProviders, HeroId, LoginBody, Me, SignupBody } from '@quiz/shared';
import { socket } from './socket';
import { getState, subscribe as subscribeGame } from './store';

/** Écran du compte ouvert à la place de l'accueil, ou null. */
export type AccountPage = 'login' | 'signup' | 'profile' | 'leaderboard' | 'friends' | 'player';

export interface AccountState {
  /** Compte connecté, ou null (invité). */
  me: Me | null;
  /** Vrai une fois la première réponse du serveur reçue : évite d'afficher « Se connecter » une fraction de seconde. */
  loaded: boolean;
  providers: AuthProviders;
  page: AccountPage | null;
  /** Message à montrer une fois (retour de la connexion 42). */
  notice: { text: string; error: boolean } | null;
  /** Joueur dont le profil est ouvert (page « player »), et la page où revenir ensuite. */
  playerId: number | null;
  returnTo: AccountPage | null;
}

let state: AccountState = { me: null, loaded: false, providers: { fortyTwo: false }, page: null, notice: null, playerId: null, returnTo: null };
const listeners = new Set<() => void>();

function setAccount(patch: Partial<AccountState>) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Hook React, comme `useStore` (net/store.ts) : le sélecteur renvoie une valeur déjà présente dans l'état. */
export function useAccount<T>(selector: (s: AccountState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

/** Identifiant du compte connecté (null : invité), pour le code hors de React. */
export function myId(): number | null {
  return state.me?.id ?? null;
}

export function openAccountPage(page: AccountPage | null) {
  setAccount({ page, notice: null });
}

/** Ouvre le profil d'un joueur (le sien : la page « Mon profil »). « Retour » ramène à la page actuelle. */
export function openPlayer(userId: number) {
  if (userId === state.me?.id) return openAccountPage('profile');
  setAccount({ page: 'player', playerId: userId, returnTo: state.page === 'player' ? state.returnTo : state.page, notice: null });
}

export function closeNotice() {
  setAccount({ notice: null });
}

/** Codes renvoyés par le serveur après la connexion 42 (`/?compte=…`). */
const RETURN_NOTICES: Record<string, { text: string; error: boolean }> = {
  '42-ok': { text: 'Connecté avec l’intra 42. Bienvenue !', error: false },
  '42-annule': { text: 'Connexion avec 42 annulée.', error: true },
  '42-email-pris': {
    text: 'Un compte existe déjà avec l’email de votre compte 42. Connectez-vous avec votre email et votre mot de passe.',
    error: true,
  },
  '42-erreur': { text: 'La connexion avec 42 a échoué. Réessayez dans un moment.', error: true },
};

/** Au démarrage : compte connecté, connexions possibles, et message de retour de l'intra 42. */
export async function loadAccount() {
  const url = new URL(window.location.href);
  const code = url.searchParams.get('compte');
  if (code !== null) {
    // L'adresse redevient propre : un rechargement ne remontre pas le message.
    url.searchParams.delete('compte');
    window.history.replaceState(null, '', url);
    const notice = RETURN_NOTICES[code];
    if (notice) setAccount({ notice, page: notice.error ? 'login' : null });
    // Retour de l'intra 42, connecté : les autres onglets doivent le savoir aussi (comme après login / signup).
    if (code === '42-ok') otherTabs?.postMessage('compte');
  }

  const [reply, providers] = await Promise.all([call('/api/auth/me'), getJson<AuthProviders>('/api/auth/providers')]);
  setAccount({ me: reply.ok ? reply.me : null, loaded: true, providers: providers ?? { fortyTwo: false } });
}

// ---------- Actions (chacune renvoie le message d'erreur à afficher, ou null) ----------

export const signup = (body: SignupBody) => reconnectAfter(send('/api/auth/signup', 'POST', body, 'profile'));
export const login = (body: LoginBody) => reconnectAfter(send('/api/auth/login', 'POST', body, null));
export const logout = () => reconnectAfter(send('/api/auth/logout', 'POST', {}, null));

/**
 * Le serveur du jeu lit le cookie de session quand la connexion s'ouvre : après une connexion ou une déconnexion,
 * on rouvre la connexion pour qu'il sache quel compte joue (pour les statistiques). Jamais pendant une partie :
 * les écrans du compte ne s'ouvrent qu'en dehors d'un salon.
 */
async function reconnectAfter(action: Promise<string | null>): Promise<string | null> {
  const error = await action;
  if (!error) {
    if (socket.connected) socket.disconnect().connect();
    otherTabs?.postMessage('compte');
  }
  return error;
}

/** Le compte a changé dans un autre onglet pendant un salon : la connexion sera rouverte à la sortie du salon. */
let reconnectAfterLobby = false;

/** Rouvre la connexion au jeu pour qu'il relise le cookie, sauf dans un salon : ce sera alors à la sortie. */
function reconnectWhenFree() {
  if (getState().lobby !== null) {
    reconnectAfterLobby = true;
    return;
  }
  reconnectAfterLobby = false;
  if (socket.connected) socket.disconnect().connect();
}

subscribeGame(() => {
  // Sortie du salon (ou fin de la partie et retour à l'accueil) : la connexion relit enfin le bon compte.
  if (reconnectAfterLobby && getState().lobby === null) reconnectWhenFree();
});

/**
 * Les onglets partagent le cookie de session. Deux messages :
 * - « compte » (connexion, inscription, déconnexion, retour de 42) : les autres onglets relisent le compte et rouvrent
 *   leur connexion. Pendant un salon ou une partie, la connexion n'est rouverte qu'à la sortie du salon : avant,
 *   elle ne l'était jamais, et l'onglet restait « en ligne » au nom d'un compte déconnecté.
 * - « profil » (pseudo, avatar, héros) : ils relisent seulement le compte. Sinon ils gardaient l'adresse d'un avatar
 *   déjà effacé (erreur 404 dans la console).
 * null si le navigateur refuse le canal.
 */
const otherTabs = (() => {
  try {
    const channel = new BroadcastChannel('quiz-compte');
    channel.onmessage = (event: MessageEvent) => {
      void loadAccount();
      if (event.data === 'compte') reconnectWhenFree();
    };
    return channel;
  } catch {
    return null;
  }
})();

/** Après un changement de profil réussi, les autres onglets relisent le compte. */
async function tellOtherTabs(action: Promise<string | null>): Promise<string | null> {
  const error = await action;
  if (!error) otherTabs?.postMessage('profil');
  return error;
}

export const rename = (username: string) => tellOtherTabs(send('/api/users/me', 'PATCH', { username }));
export const chooseHero = (hero: HeroId) => tellOtherTabs(send('/api/users/me/hero', 'PUT', { hero }));

export function uploadAvatar(file: File) {
  const form = new FormData();
  form.append('avatar', file);
  return tellOtherTabs(apply(call('/api/users/me/avatar', { method: 'PUT', body: form })));
}

/** Envoie du JSON ; si c'est accepté, garde le compte reçu et ouvre `nextPage` (undefined : on reste sur la page). */
function send(path: string, method: string, body?: object, nextPage?: AccountPage | null) {
  const init: RequestInit = { method };
  if (body) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body);
  }
  return apply(call(path, init), nextPage);
}

async function apply(request: Promise<AccountReply>, nextPage?: AccountPage | null): Promise<string | null> {
  const reply = await request;
  if (!reply.ok) return reply.error;
  setAccount({ me: reply.me, ...(nextPage !== undefined && { page: nextPage }) });
  return null;
}

/** Appel à l'API des comptes. Une panne (réseau, serveur) devient un message, comme un refus. */
async function call(path: string, init?: RequestInit): Promise<AccountReply> {
  try {
    const response = await fetch(path, init);
    if (response.status === 413) return { ok: false, error: 'Image trop lourde (2 Mo au plus).' };
    if (!response.ok) return { ok: false, error: 'Le serveur a rencontré un problème. Réessayez.' };
    return (await response.json()) as AccountReply;
  } catch {
    return { ok: false, error: 'Le serveur ne répond pas.' };
  }
}

async function getJson<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(path);
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}
