// Routes /api/friends (amis du compte connecté) et /api/players (profil public d'un joueur, visible par tous).

import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import type { FriendsReply, PlayerReply } from '@quiz/shared';
import type { Request } from 'express';
import { AccountsService } from '../accounts/accounts.service';
import { readCookie, SESSION_COOKIE } from '../accounts/cookies';
import { FriendsError, FriendsService } from './friends.service';

/** Identifiant de compte lu dans l'adresse (`/api/friends/12`) : un entier positif, sinon un refus. */
function idOf(param: string): number {
  const id = Number(param);
  if (!Number.isSafeInteger(id) || id <= 0) throw new FriendsError('Joueur inconnu.');
  return id;
}

@Controller('friends')
export class FriendsController {
  constructor(
    private readonly friends: FriendsService,
    private readonly accounts: AccountsService,
  ) {}

  /** GET /api/friends : amis et demandes en attente. */
  @Get()
  list(@Req() req: Request): Promise<FriendsReply> {
    return this.reply(req, async () => {});
  }

  /** POST /api/friends { username } : demande d'ami. */
  @Post()
  @HttpCode(200)
  request(@Req() req: Request, @Body() body: unknown): Promise<FriendsReply> {
    return this.reply(req, (me) => this.friends.request(me, body));
  }

  /** POST /api/friends/:id/accept : accepte la demande reçue de ce joueur. */
  @Post(':id/accept')
  @HttpCode(200)
  accept(@Req() req: Request, @Param('id') id: string): Promise<FriendsReply> {
    return this.reply(req, (me) => this.friends.accept(me, idOf(id)));
  }

  /** DELETE /api/friends/:id : retire cet ami, refuse sa demande ou annule la nôtre. */
  @Delete(':id')
  @HttpCode(200)
  remove(@Req() req: Request, @Param('id') id: string): Promise<FriendsReply> {
    return this.reply(req, (me) => this.friends.remove(me, idOf(id)));
  }

  /** POST /api/friends/:id/block : bloque ce joueur (et retire l'amitié ou les demandes). */
  @Post(':id/block')
  @HttpCode(200)
  block(@Req() req: Request, @Param('id') id: string): Promise<FriendsReply> {
    return this.reply(req, (me) => this.friends.block(me, idOf(id)));
  }

  /** DELETE /api/friends/:id/block : débloque ce joueur. */
  @Delete(':id/block')
  @HttpCode(200)
  unblock(@Req() req: Request, @Param('id') id: string): Promise<FriendsReply> {
    return this.reply(req, (me) => this.friends.unblock(me, idOf(id)));
  }

  /** Fait l'action pour le compte connecté, puis renvoie la liste à jour, ou le message d'un refus prévu. */
  private async reply(req: Request, action: (userId: number) => Promise<void>): Promise<FriendsReply> {
    const user = await this.accounts.userOfSession(readCookie(req, SESSION_COOKIE));
    if (!user) return { ok: false, error: 'Connectez-vous pour ajouter des amis.' };
    try {
      await action(user.id);
    } catch (e) {
      if (e instanceof FriendsError) return { ok: false, error: e.message };
      throw e;
    }
    return { ok: true, friends: await this.friends.list(user.id) };
  }
}

@Controller('players')
export class PlayersController {
  constructor(
    private readonly friends: FriendsService,
    private readonly accounts: AccountsService,
  ) {}

  /** GET /api/players/:id : profil public (statistiques, succès, dernières parties) et lien avec le visiteur. */
  @Get(':id')
  async profile(@Req() req: Request, @Param('id') id: string): Promise<PlayerReply> {
    const playerId = Number(id);
    const viewer = await this.accounts.userOfSession(readCookie(req, SESSION_COOKIE));
    const profile = Number.isSafeInteger(playerId) && playerId > 0 ? await this.friends.profile(playerId, viewer?.id ?? null) : null;
    return profile ? { ok: true, profile } : { ok: false, error: 'Ce joueur n’existe pas.' };
  }
}
