import { ConsoleLogger, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { AppModule } from './app.module';
import { ChatController } from './chat/chat.controller';
import type { AppConfig } from './config/env';
import { BodyErrorFilter } from './security/body-error.filter';
import { internalSecretMiddleware } from './security/internal-request.middleware';
import { VideoSubtitlesController } from './video/video-subtitles.controller';
import { WordMeaningsController } from './word-meanings/word-meanings.controller';

const LOGGED = new Set<unknown>([
  ChatController.name,
  VideoSubtitlesController.name,
  WordMeaningsController.name,
]);

/**
 * Errors and warnings of everything, and the one line per chat turn, subtitle
 * draft or meaning draft (ids and sizes, chat.controller.ts,
 * video-subtitles.controller.ts, word-meanings.controller.ts). Nest's own
 * `log` lines stay off: they list modules and routes, and nothing of the
 * request or the configuration is ever printed.
 */
class AppLogger extends ConsoleLogger {
  override log(message: unknown, ...rest: unknown[]): void {
    if (LOGGED.has(rest.at(-1))) super.log(message, ...rest);
  }
}

export async function createApp(config: AppConfig): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule.register(config), {
    logger: new AppLogger({ logLevels: ['error', 'warn', 'log'] }),
  });
  // Registered now, so it runs ahead of the body parsers Nest adds at init().
  app.use(internalSecretMiddleware(config.sharedSecret));
  app.useGlobalFilters(new BodyErrorFilter(app.getHttpAdapter()));
  app.enableShutdownHooks();
  return app;
}
