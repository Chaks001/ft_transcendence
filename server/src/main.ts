import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

async function bootstrap() {
  // Seul le JSON est lu (le client n'envoie rien d'autre, sauf l'avatar, lu par multer). Nest lisait aussi les
  // formulaires HTML « urlencoded » : une page piégée d'un autre site pouvait alors connecter le visiteur à un
  // compte choisi par l'attaquant (CSRF). Un formulaire ne peut pas envoyer de JSON.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  app.useBodyParser('json');
  // Toutes les routes HTTP sont servies sous /api (nginx redirige /api vers ce serveur).
  app.setGlobalPrefix('api');
  // À l'arrêt (docker compose stop / down : signal SIGTERM), Nest ferme proprement le serveur et la connexion
  // à la base (PrismaService.onModuleDestroy). Sans cela, le processus était tué net.
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3000);
  new Logger('Main').log(`Serveur démarré : ${await app.getUrl()}`);
}

bootstrap();
