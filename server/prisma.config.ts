// Configuration de l'outil Prisma (migrations, génération du client).
// DATABASE_URL vient de Docker (docker-compose.yml) ou de l'environnement en développement.

import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // `prisma generate` n'a pas besoin de la base : l'adresse peut alors manquer.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
