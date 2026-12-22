import {
  type DynamicModule,
  Inject,
  type MiddlewareConsumer,
  Module,
  type NestModule,
  type OnModuleDestroy,
} from '@nestjs/common';
import { Pool } from 'pg';

import { ChatController } from './chat/chat.controller';
import { APP_CONFIG, type AppConfig } from './config/env';
import { PG_POOL, poolOptions } from './database/pg-pool';
import { CHAT_PROVIDER } from './provider/chat-provider';
import { createProvider } from './provider/create-provider';
import { RetrievalController } from './retrieval/retrieval.controller';
import { identityFieldMiddleware } from './security/internal-request.middleware';
import { VideoSubtitlesController } from './video/video-subtitles.controller';
import { WordMeaningsController } from './word-meanings/word-meanings.controller';

@Module({})
export class AppModule implements NestModule, OnModuleDestroy {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      controllers: [
        RetrievalController,
        ChatController,
        VideoSubtitlesController,
        WordMeaningsController,
      ],
      providers: [
        { provide: APP_CONFIG, useValue: config },
        { provide: CHAT_PROVIDER, useFactory: () => createProvider(config) },
        {
          provide: PG_POOL,
          // Opens no connection until the first query.
          useFactory: () => {
            const pool = new Pool(poolOptions(config));
            // An idle connection that drops must not end the process; the
            // next query opens a new one.
            pool.on('error', () => undefined);
            return pool;
          },
        },
      ],
    };
  }

  configure(consumer: MiddlewareConsumer): void {
    // Module middleware runs after the body parsers; the secret check does not
    // (src/app.ts).
    consumer.apply(identityFieldMiddleware()).forRoutes('{*path}');
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
