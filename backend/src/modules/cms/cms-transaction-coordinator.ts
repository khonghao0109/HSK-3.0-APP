import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export type CmsTransactionOperation =
  | 'lesson.create_revision'
  | 'lesson.review'
  | 'lesson.publish'
  | 'lesson.archive'
  | 'lesson.images_update'
  | 'topic.create'
  | 'topic.create_revision'
  | 'topic.review'
  | 'topic.publish'
  | 'topic.archive'
  | 'exercise.create'
  | 'exercise.create_revision'
  | 'exercise.review'
  | 'exercise.publish'
  | 'exercise.archive'
  | 'exercise_import.commit'
  | 'question.create_revision'
  | 'question.review'
  | 'question.publish'
  | 'question.archive'
  | 'test.create'
  | 'test.update'
  | 'test.structure_update'
  | 'test.publish'
  | 'test.archive'
  | 'test.duplicate'
  | 'media_ingestion.cleanup'
  | 'video.update'
  | 'video.create_revision'
  | 'video.review'
  | 'video.publish'
  | 'video.archive'
  | 'level.update'
  | 'level.publish'
  | 'level.archive'
  | 'story.create'
  | 'story.create_revision'
  | 'story.review'
  | 'story.publish'
  | 'story.archive'
  | 'word.create'
  | 'word.create_revision'
  | 'word.review'
  | 'word.publish'
  | 'word.archive';

export type CmsTransactionCheckpoint = {
  operation: CmsTransactionOperation;
  phase: 'before_lock' | 'after_lock' | 'after_question_locks';
  entityType:
    | 'lesson'
    | 'topic'
    | 'lesson_exercise'
    | 'exercise_import'
    | 'question'
    | 'test'
    | 'media_ingestion'
    | 'video'
    | 'level'
    | 'story'
    | 'word';
  entityId: number;
  parentLessonId?: number;
  transaction: Prisma.TransactionClient;
};

/**
 * Production extension point around the real CMS transaction lock boundary.
 * Runtime behavior is intentionally a no-op; reliability harnesses may inject
 * a coordinator that observes the PostgreSQL backend and controls a barrier.
 */
@Injectable()
export class CmsTransactionCoordinator {
  checkpoint(checkpoint: CmsTransactionCheckpoint): Promise<void> {
    void checkpoint;
    return Promise.resolve();
  }
}
