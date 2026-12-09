import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { GameGateway } from './lobby/game.gateway';
import { LobbiesService } from './lobby/lobbies.service';

@Module({
  controllers: [HealthController],
  providers: [GameGateway, LobbiesService],
})
export class AppModule {}
