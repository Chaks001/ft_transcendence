// Route /api/chat : historique d'une conversation. Les messages eux-mêmes passent par Socket.IO (game.gateway.ts).

import { Controller, Get, Param, Query, Req } from '@nestjs/common';
import type { ChatHistoryReply } from '@quiz/shared';
import type { Request } from 'express';
import { AccountsService } from '../accounts/accounts.service';
import { readCookie, SESSION_COOKIE } from '../accounts/cookies';
import { isDbId } from '../db-id';
import { ChatService } from './chat.service';

/** Entier positif lu dans l'adresse, ou null. */
function positive(value: unknown): number | null {
  const n = Number(value);
  return isDbId(n) ? n : null;
}

@Controller('chat')
export class ChatController {
  constructor(
    private readonly chat: ChatService,
    private readonly accounts: AccountsService,
  ) {}

  /** GET /api/chat/:friendId?before=<id> : les 50 messages précédant `before` (les 50 derniers sans `before`). */
  @Get(':friendId')
  async history(@Req() req: Request, @Param('friendId') friendId: string, @Query('before') before: unknown): Promise<ChatHistoryReply> {
    const user = await this.accounts.userOfSession(readCookie(req, SESSION_COOKIE));
    if (!user) return { ok: false, error: 'Connectez-vous pour discuter avec vos amis.' };
    const friend = positive(friendId);
    if (friend === null) return { ok: false, error: 'Joueur inconnu.' };
    return this.chat.history(user.id, friend, before === undefined ? null : positive(before));
  }
}
