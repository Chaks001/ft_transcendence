// Comptes joueurs : inscription, connexion, sessions, profil. Les contrôleurs ne font que lire la requête et répondre.

import { createHash, randomBytes } from 'node:crypto';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import {
  checkEmail,
  checkPassword,
  checkUsername,
  isHero,
  NAME_MAX_LENGTH,
  normalizeEmail,
  type AccountReply,
  type Me,
} from '@quiz/shared';
import type { User } from '../generated/prisma/client';
import { PrismaService } from '../prisma.service';
import { avatarView, deleteAvatar, detectImageType, saveAvatar } from './avatars';
import { SESSION_DAYS } from './cookies';
import type { FortyTwoProfile } from './fortytwo';
import { LoginLimit } from './login-limit';
import { hashPassword, verifyPassword } from './password';

/** Refus prévu, avec un message à montrer au joueur (le contrôleur le renvoie tel quel). */
export class AccountError extends Error {}

const WRONG_LOGIN = 'Email ou mot de passe incorrect.';
const TOO_MANY_LOGINS = 'Trop d’essais de connexion. Réessayez dans une minute.';
const EMAIL_TAKEN = 'Un compte existe déjà avec cet email.';
const USERNAME_TAKEN = 'Ce pseudo est déjà pris.';

/** Champ texte d'un corps de requête : une autre valeur (nombre, objet, absent) devient une chaîne vide. */
export function field(body: unknown, name: string): string {
  const value = (body as Record<string, unknown> | null)?.[name];
  return typeof value === 'string' ? value : '';
}

/** Pseudo nettoyé, et sa clé d'unicité (« Perceval » et « perceval » sont le même pseudo). */
function cleanUsername(username: string): { username: string; usernameKey: string } {
  const clean = username.trim().normalize('NFC');
  return { username: clean, usernameKey: clean.toLowerCase() };
}

/** Empreinte du jeton de session : c'est elle, et non le jeton, qui est enregistrée. */
function sessionId(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Erreur de la base « valeur déjà prise » (deux inscriptions au même moment). */
function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 'P2002';
}

@Injectable()
export class AccountsService implements OnModuleInit {
  /** Échecs de connexion récents, par email et par adresse IP. */
  private readonly loginLimit = new LoginLimit();

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Au démarrage : les sessions expirées sont effacées. Sans attendre : une base lente ou absente ne retarde pas
   * le démarrage (le jeu marche sans base) ; ce sera pour le prochain démarrage.
   */
  onModuleInit() {
    this.prisma.session
      .deleteMany({ where: { expiresAt: { lt: new Date() } } })
      .then(({ count }) => count && new Logger('Comptes').log(`${count} session(s) expirée(s) effacée(s)`))
      .catch(() => {});
  }

  /** Ce que le client a le droit de savoir d'un compte (jamais l'empreinte du mot de passe). */
  toMe(user: User): Me {
    return {
      id: user.id,
      email: user.email,
      username: user.username,
      ...avatarView(user),
      fortyTwo: user.fortyTwoId !== null,
      hasPassword: user.passwordHash !== null,
    };
  }

  /** Réponse à envoyer : le compte modifié, ou le message d'un refus prévu. Une autre erreur reste une erreur 500. */
  async reply(run: () => Promise<User>): Promise<AccountReply> {
    try {
      return { ok: true, me: this.toMe(await run()) };
    } catch (e) {
      if (e instanceof AccountError) return { ok: false, error: e.message };
      throw e;
    }
  }

  // ---------- Inscription et connexion ----------

  async signup(body: unknown): Promise<User> {
    const email = normalizeEmail(field(body, 'email'));
    const { username, usernameKey } = cleanUsername(field(body, 'username'));
    const password = field(body, 'password');
    const error = checkEmail(email) ?? checkUsername(username) ?? checkPassword(password);
    if (error) throw new AccountError(error);

    if (await this.prisma.user.findUnique({ where: { email } })) throw new AccountError(EMAIL_TAKEN);
    if (await this.prisma.user.findUnique({ where: { usernameKey } })) throw new AccountError(USERNAME_TAKEN);
    try {
      return await this.prisma.user.create({ data: { email, username, usernameKey, passwordHash: await hashPassword(password) } });
    } catch (e) {
      if (isUniqueViolation(e)) throw new AccountError('Cet email ou ce pseudo vient d’être pris.');
      throw e;
    }
  }

  /** `ip` : adresse du visiteur, pour limiter les essais ratés (force brute). */
  async login(body: unknown, ip: string): Promise<User> {
    const email = normalizeEmail(field(body, 'email'));
    const password = field(body, 'password');
    // checkEmail : une adresse impossible (octet NUL compris, que PostgreSQL refuse) n'est même pas cherchée.
    if (checkEmail(email) || !password || password.length > 1024) throw new AccountError(WRONG_LOGIN);
    // L'essai est compté avant la vérification (voir LoginLimit.begin) : des essais simultanés ne passent pas tous.
    const attempt = this.loginLimit.begin(email, ip);
    if (!attempt) throw new AccountError(TOO_MANY_LOGINS);
    try {
      const user = await this.checkLogin(email, password);
      attempt.succeeded();
      return user;
    } catch (e) {
      // Une panne (base indisponible) n'est pas un mauvais mot de passe : l'essai ne compte pas.
      if (!(e instanceof AccountError)) attempt.cancel();
      throw e;
    }
  }

  private async checkLogin(email: string, password: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user?.passwordHash) {
      // Même durée qu'un vrai essai. Le message, lui, aide le joueur : un compte 42 a le sien, et l'inscription dit
      // déjà « Un compte existe déjà avec cet email ». Savoir si un email a un compte n'est donc pas un secret ici.
      await hashPassword(password);
      throw new AccountError(user ? 'Ce compte se connecte avec l’intra 42.' : WRONG_LOGIN);
    }
    if (!(await verifyPassword(password, user.passwordHash))) throw new AccountError(WRONG_LOGIN);
    return user;
  }

  /**
   * Compte lié à ce profil 42, créé à la première connexion. Le pseudo est le login 42 (suivi d'un nombre s'il est pris).
   * Si un compte « email + mot de passe » a déjà l'email de l'intra, on refuse : on ne lie pas deux comptes sans preuve
   * que c'est la même personne.
   */
  async loginWith42(profile: FortyTwoProfile): Promise<User> {
    const linked = await this.prisma.user.findUnique({ where: { fortyTwoId: profile.id } });
    if (linked) return linked;

    const email = normalizeEmail(profile.email);
    if (await this.prisma.user.findUnique({ where: { email } })) throw new AccountError('email-pris');

    for (let attempt = 1; attempt <= 100; attempt++) {
      const suffix = attempt === 1 ? '' : String(attempt);
      const base = checkUsername(profile.login) ? 'Aventurier' : profile.login;
      const { username, usernameKey } = cleanUsername(base.slice(0, NAME_MAX_LENGTH - suffix.length) + suffix);
      if (await this.prisma.user.findUnique({ where: { usernameKey } })) continue;
      try {
        return await this.prisma.user.create({ data: { email, username, usernameKey, fortyTwoId: profile.id } });
      } catch (e) {
        if (!isUniqueViolation(e)) throw e;
        // Deux retours de l'intra au même moment (deux onglets) : l'autre vient de créer ce compte. On le connecte,
        // au lieu de croire que le pseudo est pris et d'essayer 100 pseudos pour rien.
        const created = await this.prisma.user.findUnique({ where: { fortyTwoId: profile.id } });
        if (created) return created;
        if (await this.prisma.user.findUnique({ where: { email } })) throw new AccountError('email-pris');
      }
    }
    throw new Error('intra 42 : aucun pseudo libre');
  }

  // ---------- Sessions ----------

  /** Ouvre une session et renvoie le jeton à mettre dans le cookie. */
  async openSession(userId: number): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000);
    // Les sessions expirées de ce compte sont effacées au passage : sinon, une session jamais réutilisée
    // (cookie perdu, autre navigateur) restait en base pour toujours.
    await this.prisma.$transaction([
      this.prisma.session.deleteMany({ where: { userId, expiresAt: { lt: new Date() } } }),
      this.prisma.session.create({ data: { id: sessionId(token), userId, expiresAt } }),
    ]);
    return token;
  }

  /** Compte de la session, ou null (pas de jeton, jeton inconnu ou expiré). */
  async userOfSession(token: string | undefined): Promise<User | null> {
    if (!token) return null;
    const session = await this.prisma.session.findUnique({ where: { id: sessionId(token) }, include: { user: true } });
    if (!session) return null;
    if (session.expiresAt < new Date()) {
      await this.prisma.session.deleteMany({ where: { id: session.id } });
      return null;
    }
    return session.user;
  }

  async closeSession(token: string | undefined) {
    if (token) await this.prisma.session.deleteMany({ where: { id: sessionId(token) } });
  }

  // ---------- Profil ----------

  async rename(user: User, body: unknown): Promise<User> {
    const { username, usernameKey } = cleanUsername(field(body, 'username'));
    const error = checkUsername(username);
    if (error) throw new AccountError(error);
    if (usernameKey !== user.usernameKey && (await this.prisma.user.findUnique({ where: { usernameKey } }))) {
      throw new AccountError(USERNAME_TAKEN);
    }
    try {
      return await this.prisma.user.update({ where: { id: user.id }, data: { username, usernameKey } });
    } catch (e) {
      if (isUniqueViolation(e)) throw new AccountError(USERNAME_TAKEN);
      throw e;
    }
  }

  /** Remplace l'avatar. `data` : le fichier reçu (sa taille est déjà limitée par l'envoi). */
  async setAvatar(user: User, data: Buffer | undefined): Promise<User> {
    if (!data?.length) throw new AccountError('Choisissez une image.');
    const type = detectImageType(data);
    if (!type) throw new AccountError('L’avatar doit être une image PNG, JPEG ou WebP.');
    const avatar = await saveAvatar(user.id, data, type);
    // L'ancienne image n'est remplacée que si personne ne l'a changée entre-temps (deux envois au même moment) ;
    // sinon, ou si la base est en panne, la nouvelle image est effacée : aucun fichier ne reste orphelin sur le disque.
    let count: number;
    try {
      ({ count } = await this.prisma.user.updateMany({ where: { id: user.id, avatar: user.avatar }, data: { avatar } }));
    } catch (e) {
      await deleteAvatar(avatar);
      throw e;
    }
    if (count === 0) {
      await deleteAvatar(avatar);
      throw new AccountError('Votre avatar vient de changer. Réessayez.');
    }
    await deleteAvatar(user.avatar);
    return this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  }

  /**
   * Choisit un des 4 héros comme avatar. L'image envoyée est supprimée : sinon, elle passerait devant
   * et le choix ne se verrait pas.
   */
  async setHero(user: User, body: unknown): Promise<User> {
    const hero = field(body, 'hero');
    if (!isHero(hero)) throw new AccountError('Ce héros n’existe pas.');
    // Comme pour setAvatar : seulement si l'image n'a pas changé entre-temps (un envoi au même moment), sinon
    // l'image envoyée resterait sur le disque sans que la base la connaisse.
    const { count } = await this.prisma.user.updateMany({ where: { id: user.id, avatar: user.avatar }, data: { avatarHero: hero, avatar: null } });
    if (count === 0) throw new AccountError('Votre avatar vient de changer. Réessayez.');
    await deleteAvatar(user.avatar);
    return this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  }
}
