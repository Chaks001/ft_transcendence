// Comptes joueurs : règles des formulaires et réponses de l'API /api/auth et /api/users.
// Le client vérifie avec ces fonctions pour répondre tout de suite ; le serveur revérifie avec les mêmes.

import { NAME_PATTERN, NAME_RULE } from './protocol';
import type { HeroId } from './rules';

export const EMAIL_MAX_LENGTH = 254;
/**
 * Assez simple pour ne refuser aucune vraie adresse : quelque chose, @, un domaine avec un point.
 * Sans caractère de contrôle (\p{Cc}) : PostgreSQL refuse l'octet NUL dans un texte (erreur 500).
 */
const EMAIL_PATTERN = /^[^\s@\p{Cc}]+@[^\s@\p{Cc}]+\.[^\s@\p{Cc}]+$/u;

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

/** Avatar envoyé : types acceptés et taille maximale. */
export const AVATAR_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;

/** Ce que le client sait du compte connecté. */
export interface Me {
  id: number;
  email: string;
  username: string;
  /** Adresse de l'image envoyée, ou null : le client dessine le héros `avatarHero`. */
  avatarUrl: string | null;
  /** Héros choisi comme avatar (ou celui par défaut). Montré quand il n'y a pas d'image envoyée. */
  avatarHero: HeroId;
  /** Compte lié à l'intra 42. */
  fortyTwo: boolean;
  /** Faux pour un compte créé par la connexion 42 : il n'a pas de mot de passe. */
  hasPassword: boolean;
}

/**
 * Réponse de l'API des comptes. Une erreur prévue (mot de passe faux, pseudo pris…) arrive avec le code HTTP 200 :
 * un code d'erreur s'afficherait en rouge dans la console du navigateur, et le sujet l'interdit.
 */
export type AccountReply = { ok: true; me: Me | null } | { ok: false; error: string };

/** Connexions possibles, pour cacher le bouton 42 tant que l'application 42 n'est pas configurée. */
export interface AuthProviders {
  fortyTwo: boolean;
}

/** Corps de POST /api/auth/signup. */
export interface SignupBody {
  email: string;
  username: string;
  password: string;
}

/** Corps de POST /api/auth/login. */
export interface LoginBody {
  email: string;
  password: string;
}

/** Email nettoyé (espaces retirés, minuscules) : c'est cette forme qui est enregistrée et comparée. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

// Chaque fonction renvoie le message d'erreur à afficher, ou null si la valeur est bonne.

export function checkEmail(email: string): string | null {
  if (email.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(email)) return 'Adresse email invalide.';
  return null;
}

export function checkUsername(username: string): string | null {
  return NAME_PATTERN.test(username) ? null : NAME_RULE;
}

export function checkPassword(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    return `Le mot de passe doit faire ${PASSWORD_MIN_LENGTH} à ${PASSWORD_MAX_LENGTH} caractères.`;
  }
  return null;
}
