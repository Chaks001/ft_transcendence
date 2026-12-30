// Routes /api/users/me (profil du compte connecté) et /api/avatars (images des avatars).

import { Body, Controller, Get, HttpCode, Logger, NotFoundException, Param, Patch, Put, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AVATAR_MAX_BYTES, type AccountReply } from '@quiz/shared';
import type { Request, Response } from 'express';
import { FriendsService } from '../friends/friends.service';
import type { User } from '../generated/prisma/client';
import { AccountError, AccountsService } from './accounts.service';
import { AVATAR_DIR, AVATAR_FILE_PATTERN } from './avatars';
import { readCookie, SESSION_COOKIE } from './cookies';

@Controller('users/me')
export class ProfileController {
  private readonly logger = new Logger(ProfileController.name);

  constructor(
    private readonly accounts: AccountsService,
    private readonly friends: FriendsService,
  ) {}

  /** PATCH /api/users/me { username } : change le pseudo. */
  @Patch()
  @HttpCode(200)
  rename(@Req() req: Request, @Body() body: unknown): Promise<AccountReply> {
    return this.accounts.reply(async () => this.changed(await this.accounts.rename(await this.user(req), body)));
  }

  /** PUT /api/users/me/avatar (formulaire, champ `avatar`) : remplace l'avatar. Le fichier est gardé en mémoire, 2 Mo au plus. */
  @Put('avatar')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('avatar', { limits: { fileSize: AVATAR_MAX_BYTES, files: 1 } }))
  setAvatar(@Req() req: Request, @UploadedFile() file: Express.Multer.File | undefined): Promise<AccountReply> {
    return this.accounts.reply(async () => this.changed(await this.accounts.setAvatar(await this.user(req), file?.buffer)));
  }

  /** PUT /api/users/me/hero { hero } : choisit un des 4 héros comme avatar (l'image envoyée est supprimée). */
  @Put('hero')
  @HttpCode(200)
  setHero(@Req() req: Request, @Body() body: unknown): Promise<AccountReply> {
    return this.accounts.reply(async () => this.changed(await this.accounts.setHero(await this.user(req), body)));
  }

  /** Le changement est enregistré : on prévient ses amis. S'ils ne sont pas prévenus, ce n'est pas un échec du changement. */
  private async changed(user: User): Promise<User> {
    try {
      await this.friends.profileChanged(user.id);
    } catch (e) {
      this.logger.warn(`Amis de ${user.id} non prévenus : ${e instanceof Error ? e.message : e}`);
    }
    return user;
  }

  private async user(req: Request): Promise<User> {
    const user = await this.accounts.userOfSession(readCookie(req, SESSION_COOKIE));
    if (!user) throw new AccountError('Vous n’êtes plus connecté. Reconnectez-vous.');
    return user;
  }
}

@Controller('avatars')
export class AvatarsController {
  /** GET /api/avatars/<fichier> : seuls les noms créés par le serveur sont acceptés (pas de « ../ »). */
  @Get(':file')
  send(@Param('file') file: string, @Res() res: Response) {
    if (!AVATAR_FILE_PATTERN.test(file)) throw new NotFoundException();
    res.sendFile(file, {
      root: AVATAR_DIR,
      // Chaque envoi crée un nouveau nom : le fichier ne change jamais, le navigateur peut le garder.
      maxAge: '30d',
      immutable: true,
      headers: { 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" },
    });
  }
}
