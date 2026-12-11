import { Module } from '@nestjs/common';

import { MalwareModule } from '../../infrastructure/malware/malware.module';
import { StorageModule } from '../../infrastructure/storage/storage.module';

import { CmsController } from './cms.controller';
import { CmsService } from './cms.service';
import { CourseAuthoringController } from './course-authoring.controller';
import { CourseAuthoringService } from './course-authoring.service';
import { CmsTransactionCoordinator } from './cms-transaction-coordinator';
import { DataSourcesService } from './data-sources.service';
import { ExerciseAuthoringService } from './exercise-authoring.service';
import { ExerciseImportService } from './exercise-import/exercise-import.service';
import { MediaAdminService } from './media-admin.service';
import { MediaFileProcessor } from './media-ingestion/media-file.processor';
import { MediaIngestionConcurrencyLimiter } from './media-ingestion/media-ingestion-concurrency.limiter';
import { MediaIngestionReconciliationService } from './media-ingestion/media-ingestion-reconciliation.service';
import { QuestionAuthoringService } from './question-authoring.service';
import { TestAuthoringService } from './test-authoring.service';
import { ExamGenerationService } from './exam-generation/exam-generation.service';
import { MediaIngestionService } from './media-ingestion/media-ingestion.service';
import { MediaIngestionBoundaryInterceptor } from './media-ingestion/media-ingestion-boundary.interceptor';
import { MediaIngestionEnabledGuard } from './media-ingestion/media-ingestion-enabled.guard';
import { MediaUploadRateLimitGuard } from './media-ingestion/media-upload-rate-limit.guard';
import { SafeMediaUploadExceptionFilter } from './media-ingestion/safe-media-upload-exception.filter';
import { VideoAuthoringController } from './video/video-authoring.controller';
import { VideoAuthoringService } from './video/video-authoring.service';
import { VideoDictionaryService } from './video/video-dictionary.service';
import { VideoSubtitlesService } from './video/video-subtitles.service';

@Module({
  imports: [MalwareModule, StorageModule],
  controllers: [
    CmsController,
    CourseAuthoringController,
    VideoAuthoringController,
  ],
  providers: [
    CmsService,
    CourseAuthoringService,
    CmsTransactionCoordinator,
    DataSourcesService,
    ExerciseAuthoringService,
    ExerciseImportService,
    QuestionAuthoringService,
    TestAuthoringService,
    ExamGenerationService,
    MediaAdminService,
    MediaFileProcessor,
    MediaIngestionConcurrencyLimiter,
    MediaIngestionService,
    MediaIngestionReconciliationService,
    MediaIngestionBoundaryInterceptor,
    MediaIngestionEnabledGuard,
    MediaUploadRateLimitGuard,
    SafeMediaUploadExceptionFilter,
    VideoAuthoringService,
    VideoDictionaryService,
    VideoSubtitlesService,
  ],
  exports: [
    CmsService,
    ExerciseAuthoringService,
    ExerciseImportService,
    QuestionAuthoringService,
    TestAuthoringService,
    MediaAdminService,
    MediaIngestionConcurrencyLimiter,
    MediaIngestionService,
  ],
})
export class CmsModule {}
