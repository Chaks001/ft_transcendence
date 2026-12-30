import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client';

/**
 * Accès à la base de données (PostgreSQL), par Prisma. Le client est généré à partir de prisma/schema.prisma.
 * La connexion s'ouvre à la première requête : sans base, le jeu marche encore, seuls les comptes échouent.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  }

  /** À l'arrêt du serveur (main.ts : enableShutdownHooks). */
  async onModuleDestroy() {
    await this.$disconnect();
    new Logger('Base').log('Connexion à la base fermée');
  }
}
