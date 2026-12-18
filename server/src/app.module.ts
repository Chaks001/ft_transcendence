import { Module } from '@nestjs/common';
import { AccountsService } from './accounts/accounts.service';
import { AuthController } from './accounts/auth.controller';
import { AvatarsController, ProfileController } from './accounts/profile.controller';
import { ChatController } from './chat/chat.controller';
import { ChatService } from './chat/chat.service';
import { FriendsController, PlayersController } from './friends/friends.controller';
import { FriendsService } from './friends/friends.service';
import { PresenceService } from './friends/presence.service';
import { HealthController } from './health.controller';
import { GameGateway } from './lobby/game.gateway';
import { LobbiesService } from './lobby/lobbies.service';
import { PrismaService } from './prisma.service';
import { StatsController } from './stats/stats.controller';
import { StatsService } from './stats/stats.service';

@Module({
  controllers: [HealthController, AuthController, ProfileController, AvatarsController, StatsController, FriendsController, PlayersController, ChatController],
  providers: [GameGateway, LobbiesService, PrismaService, AccountsService, StatsService, FriendsService, PresenceService, ChatService],
})
export class AppModule {}
