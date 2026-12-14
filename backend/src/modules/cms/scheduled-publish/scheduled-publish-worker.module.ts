import { Module } from '@nestjs/common';

import { CmsService } from '../cms.service';
import { CmsTransactionCoordinator } from '../cms-transaction-coordinator';
import { ExerciseAuthoringService } from '../exercise-authoring.service';
import { QuestionAuthoringService } from '../question-authoring.service';
import { StoryAuthoringService } from '../story-authoring.service';
import { TestAuthoringService } from '../test-authoring.service';
import { WordAuthoringService } from '../word-authoring.service';
import { ScheduledPublishJob } from './scheduled-publish.job';
import { ScheduledPublishRunner } from './scheduled-publish.runner';

/**
 * M5.4: only the publish services the job calls, not the whole CmsModule
 * (controllers, media ingestion, malware scanner stay in the API process).
 */
@Module({
  providers: [
    CmsTransactionCoordinator,
    CmsService,
    ExerciseAuthoringService,
    QuestionAuthoringService,
    StoryAuthoringService,
    TestAuthoringService,
    WordAuthoringService,
    ScheduledPublishRunner,
    ScheduledPublishJob,
  ],
})
export class ScheduledPublishWorkerModule {}
