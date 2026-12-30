// Chat privé : conversations ouvertes, messages reçus en direct, « Vu » et « en train d'écrire ».
// L'historique vient de l'API (GET /api/chat/:ami) ; l'envoi et la réception passent par Socket.IO.

import { useSyncExternalStore } from 'react';
import { checkMessage, cleanMessage, type ChatHistoryReply, type ChatMessage } from '@quiz/shared';
import { myId } from './account';
import { loadFriends } from './friends';
import { request, socket } from './socket';

export interface Conversation {
  /** Du plus ancien au plus récent. */
  messages: ChatMessage[];
  /** Il reste des messages plus anciens à charger. */
  more: boolean;
  loading: boolean;
  error: string | null;
}

export interface ChatState {
  /** Fenêtre du chat ouverte. */
  open: boolean;
  /** Ami dont la conversation est affichée. */
  friendId: number | null;
  /** Conversations déjà chargées, par ami. */
  conversations: Record<number, Conversation>;
  /** Amis en train d'écrire, avec l'heure (ms) où l'indication disparaît. */
  typingUntil: Record<number, number>;
}

/** L'indication « écrit… » disparaît 3 s après le dernier signal ; on en envoie un toutes les 2 s au plus. */
const TYPING_SHOWN_MS = 3000;
const TYPING_EVERY_MS = 2000;

let state: ChatState = { open: false, friendId: null, conversations: {}, typingUntil: {} };
const listeners = new Set<() => void>();

function setChat(patch: Partial<ChatState>) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useChat<T>(selector: (s: ChatState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

/** Change une conversation sans toucher aux autres (l'objet est recréé : React voit le changement). */
function updateConversation(friendId: number, change: (c: Conversation) => Conversation) {
  const current = state.conversations[friendId];
  if (current) setChat({ conversations: { ...state.conversations, [friendId]: change(current) } });
}

// ---------- Ouvrir, fermer ----------

/** Ouvre le chat, sur la conversation de cet ami si on en donne un. */
export function openChat(friendId?: number) {
  setChat({ open: true, friendId: friendId ?? state.friendId });
  if (state.friendId === null) return;
  // Pas encore chargée, ou un chargement avait échoué : on (re)charge.
  const conversation = state.conversations[state.friendId];
  if (!conversation || (conversation.error && !conversation.loading)) void loadHistory(state.friendId);
}

export function closeChat() {
  setChat({ open: false });
}

/** Revient à la liste des amis (petits écrans : une seule colonne). */
export function backToList() {
  setChat({ friendId: null });
}

// ---------- Historique ----------

async function fetchHistory(friendId: number, before: number | null): Promise<ChatHistoryReply> {
  const failed = { ok: false, error: 'Impossible de charger la conversation. Réessayez.' } as const;
  try {
    const response = await fetch(`/api/chat/${friendId}${before === null ? '' : `?before=${before}`}`);
    return response.ok ? ((await response.json()) as ChatHistoryReply) : failed;
  } catch {
    return failed;
  }
}

/** Charge les derniers messages d'une conversation. */
async function loadHistory(friendId: number) {
  // Les messages déjà affichés restent pendant le chargement.
  const shown = state.conversations[friendId]?.messages ?? [];
  setChat({ conversations: { ...state.conversations, [friendId]: { messages: shown, more: false, loading: true, error: null } } });
  const reply = await fetchHistory(friendId, null);
  updateConversation(friendId, (c) =>
    reply.ok
      ? // Des messages arrivés en direct pendant le chargement sont gardés (sans doublon).
        { messages: merge(reply.messages, c.messages), more: reply.more, loading: false, error: null }
      : { ...c, loading: false, error: reply.error },
  );
}

/** Charge la page précédente (bouton « Messages plus anciens »). */
export async function loadOlder(friendId: number) {
  const conversation = state.conversations[friendId];
  if (!conversation || conversation.loading || !conversation.more) return;
  updateConversation(friendId, (c) => ({ ...c, loading: true }));
  const reply = await fetchHistory(friendId, conversation.messages[0]?.id ?? null);
  updateConversation(friendId, (c) =>
    reply.ok ? { ...c, messages: merge(reply.messages, c.messages), more: reply.more, loading: false, error: null } : { ...c, loading: false, error: reply.error },
  );
}

/** Réunit deux listes de messages, triées par identifiant (= ordre d'envoi), sans doublon. */
function merge(a: ChatMessage[], b: ChatMessage[]): ChatMessage[] {
  const byId = new Map([...a, ...b].map((m) => [m.id, m]));
  return [...byId.values()].sort((x, y) => x.id - y.id);
}

// ---------- Actions ----------

/** Envoie un message à l'ami affiché. Renvoie le message d'erreur, ou null. */
export function sendMessage(friendId: number, rawText: string): Promise<string | null> {
  const text = cleanMessage(rawText);
  const error = checkMessage(text);
  if (error) return Promise.resolve(error);
  return request((ack) => socket.emit('chat:send', { to: friendId, text }, ack));
}

export function inviteFriend(friendId: number): Promise<string | null> {
  return request((ack) => socket.emit('chat:invite', { to: friendId }, ack));
}

/**
 * Dit au serveur qu'on a lu les messages de cet ami, et les marque lus ici aussi. Sans cette mise à jour locale,
 * la conversation croirait avoir toujours un message non lu, et ne remarquerait pas le suivant.
 */
export function markRead(friendId: number) {
  socket.emit('chat:read', { from: friendId });
  const now = new Date().toISOString();
  updateConversation(friendId, (c) => ({
    ...c,
    messages: c.messages.map((m) => (m.from === friendId && m.readAt === null ? { ...m, readAt: now } : m)),
  }));
}

let lastTyping = 0;
/** Appelé à chaque frappe : le signal part au plus toutes les 2 s (inutile d'en envoyer un par lettre). */
export function notifyTyping(friendId: number) {
  const now = Date.now();
  if (now - lastTyping < TYPING_EVERY_MS) return;
  lastTyping = now;
  socket.emit('chat:typing', { to: friendId });
}

// ---------- Ce que le serveur envoie ----------

export function startChat() {
  // Reconnexion (ou changement de compte) : des messages ont pu être manqués, on recharge ce qui est affiché.
  socket.on('connect', () => {
    setChat({ conversations: {}, typingUntil: {} });
    if (state.open && state.friendId !== null) void loadHistory(state.friendId);
  });

  socket.on('chat:message', (message) => {
    const friendId = message.from === myId() ? message.to : message.from;
    updateConversation(friendId, (c) => ({ ...c, messages: merge(c.messages, [message]) }));
    if (message.from === friendId) {
      // Il a envoyé son message : il n'écrit plus.
      const { [friendId]: _, ...others } = state.typingUntil;
      setChat({ typingUntil: others });
      // Le nombre de messages non lus vient du serveur. La fenêtre de la conversation, si elle est ouverte,
      // marque le message lu (Chat.tsx), ce qui le remet à jour aussi.
      void loadFriends();
    }
  });

  socket.on('chat:read', ({ by, at }) => {
    updateConversation(by, (c) => ({
      ...c,
      messages: c.messages.map((m) => (m.to === by && m.readAt === null && m.sentAt <= at ? { ...m, readAt: at } : m)),
    }));
  });

  socket.on('chat:typing', ({ from }) => {
    setChat({ typingUntil: { ...state.typingUntil, [from]: Date.now() + TYPING_SHOWN_MS } });
    // Une fois le délai passé, on redessine pour faire disparaître « écrit… » (s'il n'a pas été renouvelé).
    setTimeout(() => {
      if ((state.typingUntil[from] ?? 0) <= Date.now()) {
        const { [from]: _, ...others } = state.typingUntil;
        setChat({ typingUntil: others });
      }
    }, TYPING_SHOWN_MS + 50);
  });
}
