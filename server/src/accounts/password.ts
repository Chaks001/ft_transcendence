// Hachage des mots de passe avec scrypt (inclus dans Node.js) : lent exprès, et salé.
// Le sel est aléatoire pour chaque mot de passe : deux comptes au même mot de passe n'ont pas la même empreinte.

import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

/** Coût recommandé par l'OWASP (N = 2^15, r = 8, p = 3). Il est écrit dans l'empreinte, pour pouvoir le changer. */
const COST = { N: 2 ** 15, r: 8, p: 3 };
const SALT_BYTES = 16;
const KEY_BYTES = 64;

function derive(password: string, salt: Buffer, keyLength: number, cost: typeof COST): Promise<Buffer> {
  // scrypt utilise 128 × N × r octets de mémoire (32 Mo ici) : la limite par défaut est juste en dessous.
  const options: ScryptOptions = { ...cost, maxmem: 256 * cost.N * cost.r };
  return new Promise((resolve, reject) => {
    // NFC : un « é » tapé sur deux claviers différents donne le même mot de passe.
    scrypt(password.normalize('NFC'), salt, keyLength, options, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

/** Empreinte à enregistrer : `scrypt$N$r$p$sel$hash` (sel et hash en base64). */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await derive(password, salt, KEY_BYTES, COST);
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64'), key.toString('base64')].join('$');
}

/** Le mot de passe correspond-il à l'empreinte ? La comparaison prend le même temps, que les octets diffèrent tôt ou tard. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, n, r, p, salt, hash] = stored.split('$');
  if (algo !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const key = await derive(password, Buffer.from(salt, 'base64'), expected.length, { N: Number(n), r: Number(r), p: Number(p) });
  return timingSafeEqual(key, expected);
}
