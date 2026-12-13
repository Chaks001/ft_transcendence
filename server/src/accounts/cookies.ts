// Cookies de connexion. Express sait les écrire (res.cookie), mais pas les lire sans un paquet de plus.

import type { CookieOptions } from 'express';

/** Cookie qui garde le jeton de session. */
export const SESSION_COOKIE = 'session';
export const SESSION_DAYS = 30;

/**
 * httpOnly : le JavaScript de la page ne peut pas le lire (une faille XSS ne vole pas la session).
 * secure : envoyé seulement en HTTPS (Chrome l'accepte aussi sur http://localhost, pour le développement).
 * sameSite lax : un autre site ne peut pas envoyer de formulaire en notre nom.
 */
export function cookieOptions(maxAgeMs: number, path = '/'): CookieOptions {
  return { httpOnly: true, secure: true, sameSite: 'lax', path, maxAge: maxAgeMs };
}

/** Valeur d'un cookie reçu, ou undefined. `req` : une requête HTTP, ou la poignée de main d'une connexion Socket.IO. */
export function readCookie(req: { headers: { cookie?: string } }, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const equals = part.indexOf('=');
    if (equals < 0 || part.slice(0, equals).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(equals + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}
