import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
} from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

import { PrismaModule } from '../../prisma/prisma.module';
import { AdminUsersModule } from '../admin-users/admin-users.module';
import { AiAccessService } from './ai-access.service';
import { AiAdminController } from './ai-admin.controller';
import { AiAdminService } from './ai-admin.service';
import { aiChatConfigProvider } from './ai-chat-config';
import { AiChatAccessGuard, AiChatFeatureGuard } from './ai-chat.guards';
import { AiChatService } from './ai-chat.service';
import { AiRagClient } from './ai-rag.client';
import { AiChatController, AiController } from './ai.controller';
import { AiService } from './ai.service';

/** chat-spec §6: every AI answer is `no-store`, refusals from guards included. */
function noStore(_request: Request, response: Response, next: NextFunction) {
  response.setHeader('Cache-Control', 'no-store');
  next();
}

/**
 * M7.4c3 (ADR-010 §3): the AI chat gateway in the core backend. It owns
 * everything tied to a user (access, history, quota, feedback, kill switch);
 * retrieval and the provider call live in `rag-api`.
 */
@Module({
  imports: [PrismaModule, AdminUsersModule],
  controllers: [AiController, AiChatController, AiAdminController],
  providers: [
    aiChatConfigProvider,
    AiAccessService,
    AiChatFeatureGuard,
    AiChatAccessGuard,
    AiService,
    AiChatService,
    AiRagClient,
    AiAdminService,
  ],
})
export class AiModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(noStore)
      .forRoutes(AiController, AiChatController, AiAdminController);
  }
}
