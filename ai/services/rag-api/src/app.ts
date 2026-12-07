import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { AppModule } from './app.module';
import type { AppConfig } from './config/env';
import { BodyErrorFilter } from './security/body-error.filter';
import { internalSecretMiddleware } from './security/internal-request.middleware';

export async function createApp(config: AppConfig): Promise<INestApplication> {
  // Only errors and warnings are logged; no request or configuration content.
  const app = await NestFactory.create(AppModule.register(config), {
    logger: ['error', 'warn'],
  });
  // Registered now, so it runs ahead of the body parsers Nest adds at init().
  app.use(internalSecretMiddleware(config.sharedSecret));
  app.useGlobalFilters(new BodyErrorFilter(app.getHttpAdapter()));
  app.enableShutdownHooks();
  return app;
}
