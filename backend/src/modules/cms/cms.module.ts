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
import { LevelAuthoringController } from './level-authoring.controller';
import { LevelAuthoringService } from './level-authoring.service';
import { MeaningBatchAdminController } from './meaning-batch-admin.controller';
import { MeaningBatchAdminService } from './meaning-batch-admin.service';
import { MediaAdminService } from './media-admin.service';
import { MediaFileProcessor } from './media-ingestion/media-file.processor';
import { MediaIngestionConcurrencyLimiter } from './media-ingestion/media-ingestion-concurrency.limiter';
import { MediaIngestionReconciliationService } from './media-ingestion/media-ingestion-reconciliation.service';
import { QuestionAuthoringService } from './question-authoring.service';
import { QuestionImportController } from './question-import.controller';
import { QuestionImportService } from './question-import.service';
import { ScheduledPublishController } from './scheduled-publish/scheduled-publish.controller';
import { ScheduledPublishRunner } from './scheduled-publish/scheduled-publish.runner';
import { ScheduledPublishService } from './scheduled-publish/scheduled-publish.service';
import { StoryAuthoringController } from './story-authoring.controller';
import { StoryAuthoringService } from './story-authoring.service';
import { TestAuthoringService } from './test-authoring.service';
import { WordAuthoringController } from './word-authoring.controller';
import { WordAuthoringService } from './word-authoring.service';
import { WordImportController } from './word-import.controller';
import { WordImportService } from './word-import.service';
import { ExamGenerationService } from './exam-generation/exam-generation.service';
import { MediaIngestionService } from './media-ingestion/media-ingestion.service';
import { MediaIngestionBoundaryInterceptor } from './media-ingestion/media-ingestion-boundary.interceptor';
import { MediaIngestionEnabledGuard } from './media-ingestion/media-ingestion-enabled.guard';
import { MediaUploadRateLimitGuard } from './media-ingestion/media-upload-rate-limit.guard';
import { SafeMediaUploadExceptionFilter } from './media-ingestion/safe-media-upload-exception.filter';
import { VideoAuthoringController } from './video/video-authoring.controller';
import { VideoAuthoringService } from './video/video-authoring.service';
import { VideoDictionaryService } from './video/video-dictionary.service';
import {
  videoSubtitleDraftConfigProvider,
  VideoSubtitleDraftService,
} from './video/video-subtitle-draft.service';
import { VideoSubtitlesService } from './video/video-subtitles.service';

@Module({
  imports: [MalwareModule, StorageModule],
  controllers: [
    CmsController,
    CourseAuthoringController,
    LevelAuthoringController,
    MeaningBatchAdminController,
    QuestionImportController,
    ScheduledPublishController,
    StoryAuthoringController,
    VideoAuthoringController,
    WordAuthoringController,
    WordImportController,
  ],
  providers: [
    CmsService,
    CourseAuthoringService,
    LevelAuthoringService,
    MeaningBatchAdminService,
    ScheduledPublishRunner,
    ScheduledPublishService,
    StoryAuthoringService,
    WordAuthoringService,
    WordImportService,
    CmsTransactionCoordinator,
    DataSourcesService,
    ExerciseAuthoringService,
    ExerciseImportService,
    QuestionAuthoringService,
    QuestionImportService,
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
    videoSubtitleDraftConfigProvider,
    VideoSubtitleDraftService,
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
