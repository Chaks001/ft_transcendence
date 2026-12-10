import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // Toutes les routes HTTP sont servies sous /api (nginx redirige /api vers ce serveur).
  app.setGlobalPrefix('api');
  await app.listen(process.env.PORT ?? 3000);
  new Logger('Main').log(`Serveur démarré : ${await app.getUrl()}`);
}

bootstrap();
