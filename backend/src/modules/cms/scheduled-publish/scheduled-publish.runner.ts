import {
  HttpStatus,
  Inject,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ScheduledPublish } from '@prisma/client';

import {
  JOB_NAMES,
  JobQueuePort,
} from '../../../infrastructure/jobs/job-queue.port';
import { PrismaService } from '../../../prisma/prisma.service';
import { CmsService } from '../cms.service';
import { CmsActor } from '../cms-workflow';
import { ExerciseAuthoringService } from '../exercise-authoring.service';
import { QuestionAuthoringService } from '../question-authoring.service';
import { StoryAuthoringService } from '../story-authoring.service';
import { TestAuthoringService } from '../test-authoring.service';
import { WordAuthoringService } from '../word-authoring.service';
import {
  isBusinessPublishError,
  scheduledPublishAudit,
  scheduledPublishJobKey,
} from './scheduled-publish.service';

export type ScheduledPublishOutcome = 'noop' | 'done' | 'failed';

/** Grace before the sweeper re-sends a pending schedule whose job is missing. */
const SWEEP_GRACE_MS = 2 * 60_000;
/** Infrastructure failures before a schedule is given up as `failed`. */
const MAX_ATTEMPTS = 5;

/**
 * M5.4: the job handler. Calls the existing publish path with the requester
 * as actor, so its own actor lock, review/readiness checks and audit apply.
 */
@Injectable()
export class ScheduledPublishRunner {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(JobQueuePort) private readonly jobQueue: JobQueuePort,
    private readonly cms: CmsService,
    private readonly exercises: ExerciseAuthoringService,
    private readonly questions: QuestionAuthoringService,
    private readonly stories: StoryAuthoringService,
    private readonly tests: TestAuthoringService,
    private readonly words: WordAuthoringService,
  ) {}

  async run(
    scheduleId: number,
    now = new Date(),
  ): Promise<ScheduledPublishOutcome> {
    try {
      return await this.attempt(scheduleId, now);
    } catch (error: unknown) {
      // Count it so a deterministic error cannot be re-run by pg-boss and
      // the sweeper forever; below the cap it propagates for a retry.
      const gaveUp = await this.recordInfraFailure(scheduleId, error).catch(
        () => false,
      );
      if (gaveUp) return 'failed';
      throw error;
    }
  }

  private attempt(
    scheduleId: number,
    now: Date,
  ): Promise<ScheduledPublishOutcome> {
    return this.prisma.$transaction(
      async (tx) => {
        // The row lock serializes this job with cancel/reschedule and with a
        // duplicate job; the publish itself runs in its own transaction.
        const locked = await tx.$queryRaw<Array<{ id: number }>>`
          SELECT id FROM "ScheduledPublish" WHERE id = ${scheduleId} FOR UPDATE`;
        if (locked.length === 0) return 'noop';
        const row = await tx.scheduledPublish.findUniqueOrThrow({
          where: { id: scheduleId },
        });
        // Cancelled, already handled, or an old job left by a reschedule.
        if (row.status !== 'pending' || now < row.publishAt) return 'noop';

        const context = { correlationId: `scheduled-publish:${row.id}` };
        try {
          // A re-run after the publish committed but before `done` was
          // written: `test` would otherwise fail on its moved updatedAt.
          const published = await tx.auditLog.findFirst({
            where: {
              correlationId: context.correlationId,
              action: { endsWith: '.published' },
            },
            select: { id: true },
          });
          if (!published) {
            await this.publish(
              row,
              { id: row.requestedById, role: 'admin' },
              context,
            );
          }
        } catch (error: unknown) {
          // Infrastructure errors propagate so pg-boss retries the job.
          if (!isBusinessPublishError(error)) throw error;
          const body = error.getResponse() as { code?: unknown };
          const lastError = {
            status: error.getStatus(),
            code:
              typeof body.code === 'string'
                ? body.code
                : (HttpStatus[error.getStatus()] ?? 'ERROR'),
            message: error.message,
          };
          const failed = await tx.scheduledPublish.update({
            where: { id: row.id },
            data: { status: 'failed', lastError },
          });
          await scheduledPublishAudit(
            tx,
            row.requestedById,
            context,
            'scheduled_publish.failed',
            failed,
            { error: lastError },
          );
          return 'failed';
        }
        const done = await tx.scheduledPublish.update({
          where: { id: row.id },
          data: { status: 'done', completedAt: new Date() },
        });
        await scheduledPublishAudit(
          tx,
          row.requestedById,
          context,
          'scheduled_publish.done',
          done,
        );
        return 'done';
      },
      { timeout: 60_000 },
    );
  }

  /** Returns true when the schedule hit MAX_ATTEMPTS and is now `failed`. */
  private recordInfraFailure(
    scheduleId: number,
    error: unknown,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM "ScheduledPublish" WHERE id = ${scheduleId} FOR UPDATE`;
      const row = await tx.scheduledPublish.findUnique({
        where: { id: scheduleId },
      });
      if (row?.status !== 'pending') return false;
      const attempts = row.attempts + 1;
      if (attempts < MAX_ATTEMPTS) {
        await tx.scheduledPublish.update({
          where: { id: row.id },
          data: { attempts },
        });
        return false;
      }
      const lastError = {
        status: 500,
        code: 'SCHEDULE_PUBLISH_ERROR',
        message: (error instanceof Error ? error.message : String(error)).slice(
          0,
          500,
        ),
      };
      const failed = await tx.scheduledPublish.update({
        where: { id: row.id },
        data: { status: 'failed', attempts, lastError },
      });
      await scheduledPublishAudit(
        tx,
        row.requestedById,
        { correlationId: `scheduled-publish:${row.id}` },
        'scheduled_publish.failed',
        failed,
        { error: lastError },
      );
      return true;
    });
  }

  /** Safety net: re-send overdue pending schedules (same singletonKey). */
  async sweep(now = new Date()): Promise<number> {
    const due = await this.prisma.scheduledPublish.findMany({
      where: {
        status: 'pending',
        publishAt: { lt: new Date(now.getTime() - SWEEP_GRACE_MS) },
      },
      orderBy: { publishAt: 'asc' },
      select: { id: true, updatedAt: true },
      take: 500,
    });
    for (const row of due) {
      await this.jobQueue.send(
        JOB_NAMES.CMS_SCHEDULED_PUBLISH,
        { scheduleId: row.id },
        { singletonKey: scheduledPublishJobKey(row) },
      );
    }
    return due.length;
  }

  private publish(
    row: ScheduledPublish,
    actor: CmsActor,
    context: { correlationId: string },
  ): Promise<unknown> {
    const id = row.entityId;
    const revisionId = row.revisionId ?? 0;
    switch (row.entityType) {
      case 'lesson':
        return this.cms.publishLessonRevision(actor, id, revisionId, context);
      case 'topic':
        return this.cms.publishTopicRevision(actor, id, revisionId, context);
      case 'lesson_exercise':
        return this.exercises.publishExerciseRevision(
          actor,
          id,
          revisionId,
          context,
        );
      case 'question':
        return this.questions.publishQuestionRevision(
          actor,
          id,
          revisionId,
          context,
        );
      case 'story':
        return this.stories.publishStoryRevision(
          actor,
          id,
          revisionId,
          context,
        );
      case 'word':
        return this.words.publishWordRevision(actor, id, revisionId, context);
      case 'test':
        return this.tests.publishTest(
          actor,
          id,
          { expectedUpdatedAt: row.expectedUpdatedAt?.toISOString() ?? '' },
          context,
        );
      default:
        throw new UnprocessableEntityException({
          code: 'SCHEDULE_ENTITY_UNSUPPORTED',
          message: 'This content type cannot be scheduled.',
        });
    }
  }
}
