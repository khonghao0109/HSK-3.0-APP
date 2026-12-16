import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import {
  CustomThrottlerGuard,
  ipTracker,
} from './common/guards/custom-throttler.guard';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { JsonBodyDepthMiddleware } from './common/middleware/json-body-depth.middleware';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import appConfig from './config/app.config';
import databaseConfig from './config/database.config';
import { envValidationSchema } from './config/env.validation';
import jwtConfig from './config/jwt.config';
import mediaConfig from './config/media.config';
import { AdminDashboardModule } from './modules/admin-dashboard/admin-dashboard.module';
import { AdminUsersModule } from './modules/admin-users/admin-users.module';
import { AiModule } from './modules/ai/ai.module';
import { AuthModule } from './modules/auth/auth.module';
import { CmsModule } from './modules/cms/cms.module';
import { ContentReportModule } from './modules/content-report/content-report.module';
import { DictionaryModule } from './modules/dictionary/dictionary.module';
import { ExamModule } from './modules/exam/exam.module';
import { HealthModule } from './modules/health/health.module';
import { LegalModule } from './modules/legal/legal.module';
import { LearningModule } from './modules/learning/learning.module';
import {
  isNotMediaContentRoute,
  mediaContentIpLimit,
} from './modules/media/media-content-ip-throttle';
import { MediaModule } from './modules/media/media.module';
import { MediaObservabilityModule } from './infrastructure/observability/media-observability.module';
import { PostgresThrottlerStorage } from './infrastructure/rate-limit/postgres-throttler.storage';
import { RateLimitModule } from './infrastructure/rate-limit/rate-limit.module';
import { JobsModule } from './infrastructure/jobs/jobs.module';
import { OnboardingModule } from './modules/onboarding/onboarding.module';
import { PlacementModule } from './modules/placement/placement.module';
import { PronunciationModule } from './modules/pronunciation/pronunciation.module';
import { RemindersModule } from './modules/reminders/reminders.module';
import { UserModule } from './modules/user/user.module';
import { LearnerVideoModule } from './modules/video/learner-video.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig, databaseConfig, jwtConfig, mediaConfig],
      validationSchema: envValidationSchema,
    }),
    ThrottlerModule.forRootAsync({
      imports: [RateLimitModule],
      inject: [PostgresThrottlerStorage],
      useFactory: (storage: PostgresThrottlerStorage) => ({
        throttlers: [
          {
            // The content route keys `default` by grant, so this keeps a per-IP ceiling there only.
            // Listed first so a blocked IP is refused before a grant counter row is written.
            name: 'mediaContentIp',
            ttl: 60_000,
            limit: mediaContentIpLimit,
            getTracker: ipTracker,
            skipIf: isNotMediaContentRoute,
          },
          {
            ttl: 60_000,
            // Browser E2E deliberately exercises many authenticated navigations from
            // one loopback address. Production keeps the fail-closed global limit.
            limit: process.env.NODE_ENV === 'test' ? 1_000 : 20,
          },
        ],
        // Counters live in PostgreSQL so all replicas enforce one limit.
        storage,
      }),
    }),
    PrismaModule,
    JobsModule.register({ isWorker: false }),
    MediaObservabilityModule,
    AuthModule,
    AdminDashboardModule,
    AdminUsersModule,
    CmsModule,
    UserModule,
    DictionaryModule,
    HealthModule,
    LegalModule,
    LearningModule,
    ExamModule,
    MediaModule,
    OnboardingModule,
    PlacementModule,
    RemindersModule,
    AiModule,
    LearnerVideoModule,
    ContentReportModule,
    PronunciationModule,
  ],
  controllers: [],
  providers: [
    {
      provide: APP_GUARD,
      useClass: CustomThrottlerGuard,
    },
    // One response envelope for every JSON success and error (review A-03).
    { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(RequestIdMiddleware, JsonBodyDepthMiddleware)
      .forRoutes('{*splat}');
  }
}
