// Routes /api/auth : inscription, connexion (email ou intra 42), déconnexion, compte connecté.

import { randomBytes } from 'node:crypto';
import { Body, Controller, Get, HttpCode, Logger, Post, Query, Req, Res } from '@nestjs/common';
import type { AccountReply, AuthProviders } from '@quiz/shared';
import type { Request, Response } from 'express';
import type { User } from '../generated/prisma/client';
import { AccountError, AccountsService } from './accounts.service';
import { cookieOptions, readCookie, SESSION_COOKIE, SESSION_DAYS } from './cookies';
import { authorizeUrl, fetchProfile, fortyTwoConfig } from './fortytwo';

/** Cookie du `state` OAuth : il prouve que le retour de l'intra répond à une demande partie de ce navigateur. */
const STATE_COOKIE = 'ft42_state';
const STATE_PATH = '/api/auth/42';
const STATE_MAX_AGE_MS = 10 * 60 * 1000;

@Controller('auth')
export class AuthController {
  private readonly logger = new Logger('Comptes');

  constructor(private readonly accounts: AccountsService) {}

  /** GET /api/auth/providers : le bouton « Se connecter avec 42 » n'apparaît que si l'application 42 est configurée. */
  @Get('providers')
  providers(): AuthProviders {
    return { fortyTwo: fortyTwoConfig() !== null };
  }

  /** GET /api/auth/me : le compte connecté, ou `me: null` (pas d'erreur : être invité est normal). */
  @Get('me')
  async me(@Req() req: Request): Promise<AccountReply> {
    const user = await this.accounts.userOfSession(readCookie(req, SESSION_COOKIE));
    return { ok: true, me: user && this.accounts.toMe(user) };
  }

  @Post('signup')
  @HttpCode(200)
  signup(@Body() body: unknown, @Res({ passthrough: true }) res: Response): Promise<AccountReply> {
    return this.logIn(res, () => this.accounts.signup(body));
  }

  @Post('login')
  @HttpCode(200)
  login(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response): Promise<AccountReply> {
    return this.logIn(res, () => this.accounts.login(body, clientIp(req)));
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<AccountReply> {
    // Le client envoie {} en JSON. Un formulaire d'un autre site ne le peut pas : il ne déconnecte personne (CSRF).
    if (!req.is('application/json')) return { ok: false, error: 'Demande invalide.' };
    await this.accounts.closeSession(readCookie(req, SESSION_COOKIE));
    res.clearCookie(SESSION_COOKIE, cookieOptions(0));
    return { ok: true, me: null };
  }

  /** GET /api/auth/42 : départ vers la page de connexion de l'intra. */
  @Get('42')
  start42(@Res() res: Response) {
    const config = fortyTwoConfig();
    if (!config) return res.redirect('/?compte=42-erreur');
    const state = randomBytes(16).toString('base64url');
    res.cookie(STATE_COOKIE, state, cookieOptions(STATE_MAX_AGE_MS, STATE_PATH));
    res.redirect(authorizeUrl(config, state));
  }

  /**
   * GET /api/auth/42/callback : retour de l'intra. On revient toujours à l'accueil, avec `?compte=…` pour dire
   * au client ce qui s'est passé (un code connu, jamais un texte venu de l'adresse).
   */
  @Get('42/callback')
  async callback42(@Req() req: Request, @Res() res: Response, @Query('code') code: unknown, @Query('state') state: unknown, @Query('error') error: unknown) {
    const expected = readCookie(req, STATE_COOKIE);
    res.clearCookie(STATE_COOKIE, cookieOptions(0, STATE_PATH));
    if (error === 'access_denied') return res.redirect('/?compte=42-annule');
    const config = fortyTwoConfig();
    if (!config || typeof code !== 'string' || typeof state !== 'string' || !expected || state !== expected) {
      return res.redirect('/?compte=42-erreur');
    }
    try {
      const user = await this.accounts.loginWith42(await fetchProfile(config, code));
      await this.setSession(res, user);
      res.redirect('/?compte=42-ok');
    } catch (e) {
      if (e instanceof AccountError) return res.redirect('/?compte=42-email-pris');
      this.logger.warn(`Connexion 42 échouée : ${(e as Error).message}`);
      res.redirect('/?compte=42-erreur');
    }
  }

  /** Connecte le compte trouvé par `getUser`, ou renvoie le message d'erreur prévu. */
  private async logIn(res: Response, getUser: () => Promise<User>): Promise<AccountReply> {
    return this.accounts.reply(async () => {
      const user = await getUser();
      await this.setSession(res, user);
      return user;
    });
  }

  private async setSession(res: Response, user: User) {
    res.cookie(SESSION_COOKIE, await this.accounts.openSession(user.id), cookieOptions(SESSION_DAYS * 24 * 3600 * 1000));
  }
}

/**
 * Adresse IP du visiteur. Derrière nginx, la connexion vient de nginx : il donne la vraie adresse dans X-Real-IP
 * (et le port du serveur n'est pas ouvert hors de Docker, donc personne d'autre ne peut écrire cet en-tête).
 */
function clientIp(req: Request): string {
  const forwarded = req.headers['x-real-ip'];
  return (typeof forwarded === 'string' && forwarded) || req.socket.remoteAddress || '';
}
