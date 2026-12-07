import {
  type DynamicModule,
  type MiddlewareConsumer,
  Module,
  type NestModule,
} from '@nestjs/common';

import type { AppConfig } from './config/env';
import { CHAT_PROVIDER } from './provider/chat-provider';
import { createProvider } from './provider/create-provider';
import { identityFieldMiddleware } from './security/internal-request.middleware';

@Module({})
export class AppModule implements NestModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      providers: [
        { provide: CHAT_PROVIDER, useFactory: () => createProvider(config) },
      ],
    };
  }

  configure(consumer: MiddlewareConsumer): void {
    // Module middleware runs after the body parsers; the secret check does not
    // (src/app.ts).
    consumer.apply(identityFieldMiddleware()).forRoutes('{*path}');
  }
}
