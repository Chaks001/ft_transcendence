// Chat privé entre amis : envoi, historique, messages lus, « en train d'écrire » et invitations dans un salon.
// Les messages sont gardés en base ; ils arrivent en direct par Socket.IO à toutes les connexions des deux comptes.

import { Injectable } from '@nestjs/common';
import { checkMessage, cleanMessage, HISTORY_PAGE, type ChatHistoryReply, type ChatMessage } from '@quiz/shared';
import type { Message } from '../generated/prisma/client';
import { FriendsError, FriendsService } from '../friends/friends.service';
import { PresenceService } from '../friends/presence.service';
import { PrismaService } from '../prisma.service';

/** Au plus 10 messages par tranche de 10 secondes et par compte : contre le spam et les scripts. */
const RATE_LIMIT = 10;
const RATE_WINDOW_MS = 10_000;

function toView(m: Message): ChatMessage {
  return {
    id: m.id,
    from: m.senderId,
    to: m.receiverId,
    text: m.text,
    invite: m.invite,
    sentAt: m.sentAt.toISOString(),
    readAt: m.readAt?.toISOString() ?? null,
  };
}

@Injectable()
export class ChatService {
  /** Dates des derniers messages envoyés par chaque compte (pour la limite d'envoi). */
  private readonly recent = new Map<number, number[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly presence: PresenceService,
    private readonly friends: FriendsService,
  ) {}

  /** Envoie un message texte à un ami. */
  async send(from: number, to: number, rawText: string) {
    const text = cleanMessage(rawText);
    const error = checkMessage(text);
    if (error) throw new FriendsError(error);
    await this.deliver(from, to, { text });
  }

  /** Invite un ami dans un salon (le code est vérifié par l'appelant : le salon existe et attend des joueurs). */
  async invite(from: number, to: number, code: string) {
    await this.deliver(from, to, { text: '', invite: code });
  }

  private async deliver(from: number, to: number, content: { text: string; invite?: string }) {
    if (from === to) throw new FriendsError('Vous ne pouvez pas vous écrire à vous-même.');
    // Un blocage retire l'amitié : cette vérification suffit aussi pour lui.
    if (!(await this.friends.areFriends(from, to))) throw new FriendsError('Vous ne pouvez écrire qu’à vos amis.');
    this.checkRate(from);
    const message = toView(await this.prisma.message.create({ data: { senderId: from, receiverId: to, ...content } }));
    this.presence.send([from, to], 'chat:message', message);
  }

  private checkRate(userId: number) {
    const now = Date.now();
    const times = (this.recent.get(userId) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
    if (times.length >= RATE_LIMIT) throw new FriendsError('Doucement ! Attendez quelques secondes avant d’envoyer un autre message.');
    times.push(now);
    this.recent.set(userId, times);
  }

  /** Une page de la conversation avec un ami : les messages plus anciens que `before` (identifiant), du plus ancien au plus récent. */
  async history(userId: number, friendId: number, before: number | null): Promise<ChatHistoryReply> {
    if (!(await this.friends.areFriends(userId, friendId))) return { ok: false, error: 'Vous ne pouvez lire que les conversations avec vos amis.' };
    const rows = await this.prisma.message.findMany({
      where: {
        OR: [
          { senderId: userId, receiverId: friendId },
          { senderId: friendId, receiverId: userId },
        ],
        ...(before !== null && { id: { lt: before } }),
      },
      // Les plus récents d'abord, un de plus que la page : s'il existe, il reste des messages plus anciens.
      orderBy: { id: 'desc' },
      take: HISTORY_PAGE + 1,
    });
    const more = rows.length > HISTORY_PAGE;
    return { ok: true, messages: rows.slice(0, HISTORY_PAGE).reverse().map(toView), more };
  }

  /** Le compte a lu les messages de cet ami : ils sont marqués lus, et l'ami voit « Vu ». */
  async markRead(userId: number, friendId: number) {
    const at = new Date();
    const { count } = await this.prisma.message.updateMany({ where: { senderId: friendId, receiverId: userId, readAt: null }, data: { readAt: at } });
    if (count === 0) return;
    this.presence.send([friendId], 'chat:read', { by: userId, at: at.toISOString() });
    // Les autres onglets du compte mettent à jour leur nombre de messages non lus.
    this.presence.notify([userId]);
  }

  /** Relaye « en train d'écrire » à un ami (rien n'est gardé en base). */
  async typing(userId: number, friendId: number) {
    if (await this.friends.areFriends(userId, friendId)) this.presence.send([friendId], 'chat:typing', { from: userId });
  }
}
