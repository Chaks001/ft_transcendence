// Identifiants des lignes de la base (comptes, messages) reçus dans une adresse ou un message Socket.IO.

/** Plus grand entier d'une colonne PostgreSQL INTEGER : au-delà, la base refuse la requête (erreur 500). */
export const MAX_DB_ID = 2_147_483_647;

/** Un identifiant possible : entier, positif, et pas trop grand pour la base. */
export function isDbId(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) > 0 && (value as number) <= MAX_DB_ID;
}
