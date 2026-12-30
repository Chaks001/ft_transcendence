// Chat privé entre amis : règles des messages et réponses de l'API /api/chat.
// Le client vérifie avec ces fonctions pour répondre tout de suite ; le serveur revérifie avec les mêmes.

export const MESSAGE_MAX_LENGTH = 500;
/** Messages chargés à la fois (les plus récents d'abord, puis « Messages plus anciens »). */
export const HISTORY_PAGE = 50;

/** Un message, ou une invitation à rejoindre un salon (`invite` : son code). */
export interface ChatMessage {
  id: number;
  /** Compte de l'expéditeur et du destinataire. */
  from: number;
  to: number;
  text: string;
  invite: string | null;
  /** Dates ISO. `readAt` vide : pas encore lu par le destinataire. */
  sentAt: string;
  readAt: string | null;
}

/** GET /api/chat/:friendId : une page de la conversation, dans l'ordre chronologique. */
export type ChatHistoryReply = { ok: true; messages: ChatMessage[]; more: boolean } | { ok: false; error: string };

/**
 * Message nettoyé : caractères de contrôle retirés (sauf tabulation et retour à la ligne ; PostgreSQL refuse
 * l'octet NUL), espaces retirés au début et à la fin, retours à la ligne en trop réduits.
 */
export function cleanMessage(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
    .trim()
    .replace(/\n{3,}/g, '\n\n');
}

/** Message d'erreur à afficher, ou null si le texte (déjà nettoyé) est bon. */
export function checkMessage(text: string): string | null {
  if (!text) return 'Écrivez un message.';
  if (text.length > MESSAGE_MAX_LENGTH) return `Message trop long (${MESSAGE_MAX_LENGTH} caractères au plus).`;
  return null;
}
