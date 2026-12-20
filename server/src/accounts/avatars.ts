// Avatars envoyés par les joueurs : rangés dans un dossier (un volume Docker en production), servis par /api/avatars/.

import { randomBytes } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { defaultHero, isHero, type HeroId } from '@quiz/shared';

/** Dossier des avatars. En développement : server/data/avatars (ignoré par git). */
export const AVATAR_DIR = resolve(process.env.AVATAR_DIR ?? 'data/avatars');

/** Nom d'un fichier que nous avons créé : `<id du joueur>-<16 caractères aléatoires>.<type>`. */
export const AVATAR_FILE_PATTERN = /^\d+-[0-9a-f]{16}\.(png|jpg|webp)$/;

type ImageType = 'png' | 'jpg' | 'webp';

/**
 * Vrai type de l'image, lu dans ses premiers octets (la « signature »), ou null.
 * On ne croit pas le type annoncé par le navigateur : n'importe quel fichier peut se dire image/png.
 */
export function detectImageType(data: Buffer): ImageType | null {
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpg';
  if (data.subarray(0, 4).toString('latin1') === 'RIFF' && data.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

/** Enregistre l'image et renvoie son nom de fichier. Un nouveau nom à chaque envoi : le navigateur ne garde pas l'ancienne. */
export async function saveAvatar(userId: number, data: Buffer, type: ImageType): Promise<string> {
  await mkdir(AVATAR_DIR, { recursive: true });
  const name = `${userId}-${randomBytes(8).toString('hex')}.${type}`;
  await writeFile(join(AVATAR_DIR, name), data);
  return name;
}

/** Supprime un ancien avatar (rien à faire s'il n'existe plus). */
export async function deleteAvatar(name: string | null) {
  if (name && AVATAR_FILE_PATTERN.test(name)) await rm(join(AVATAR_DIR, name), { force: true });
}

/** Ce que le client reçoit pour dessiner l'avatar d'un compte : l'image envoyée, sinon le héros choisi (ou celui par défaut). */
export function avatarView(user: { id: number; avatar: string | null; avatarHero: string | null }): { avatarUrl: string | null; avatarHero: HeroId } {
  return {
    avatarUrl: user.avatar ? `/api/avatars/${user.avatar}` : null,
    avatarHero: isHero(user.avatarHero) ? user.avatarHero : defaultHero(user.id),
  };
}
