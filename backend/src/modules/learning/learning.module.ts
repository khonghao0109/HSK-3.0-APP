import { Module } from '@nestjs/common';
import { LearningController } from './learning.controller';
import { LevelsController } from './levels.controller';
import { LessonsController } from './lessons.controller';
import { LearningService } from './learning.service';
import { StoriesController } from './stories.controller';
import { TopicsController } from './topics.controller';
import { LessonActivityController } from './activity/lesson-activity.controller';
import { LessonActivityService } from './activity/lesson-activity.service';
import { LessonActivityTransactionCoordinator } from './activity/lesson-activity-transaction-coordinator';
import { ProgressController } from './activity/progress.controller';
import { LearningCourseController } from './course/learning-course.controller';
import { LearningCourseService } from './course/learning-course.service';
import { LearningPathController } from './path/learning-path.controller';
import { LearningPathService } from './path/learning-path.service';
import { LearningHomeController } from './home/learning-home.controller';
import { LearningHomeService } from './home/learning-home.service';
import { MistakesController } from './mistakes/mistakes.controller';
import { MistakesService } from './mistakes/mistakes.service';
import { ReviewController } from './review/review.controller';
import { ReviewSessionService } from './review/review-session.service';
import { ReviewService } from './review/review.service';
import { OnboardingModule } from '../onboarding/onboarding.module';

@Module({
  imports: [OnboardingModule],
  controllers: [
    LearningController,
    LevelsController,
    LessonsController,
    TopicsController,
    StoriesController,
    LessonActivityController,
    ProgressController,
    LearningPathController,
    LearningCourseController,
    LearningHomeController,
    ReviewController,
    MistakesController,
  ],
  providers: [
    LearningService,
    LessonActivityService,
    LessonActivityTransactionCoordinator,
    LearningPathService,
    LearningCourseService,
    LearningHomeService,
    ReviewService,
    ReviewSessionService,
    MistakesService,
  ],
  exports: [LessonActivityService],
})
export class LearningModule {}
