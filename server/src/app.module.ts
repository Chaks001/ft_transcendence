import { Module } from '@nestjs/common';
import { AccountsService } from './accounts/accounts.service';
import { AuthController } from './accounts/auth.controller';
import { AvatarsController, ProfileController } from './accounts/profile.controller';
import { HealthController } from './health.controller';
import { GameGateway } from './lobby/game.gateway';
import { LobbiesService } from './lobby/lobbies.service';
import { PrismaService } from './prisma.service';

@Module({
  controllers: [HealthController, AuthController, ProfileController, AvatarsController],
  providers: [GameGateway, LobbiesService, PrismaService, AccountsService],
})
export class AppModule {}
