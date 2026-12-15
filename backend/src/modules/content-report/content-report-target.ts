import { Prisma } from '@prisma/client';

import {
  buildAnyLessonReadyWhere,
  PUBLIC_CONTENT_WHERE,
} from '../../common/policies/lesson-readiness.policy';
import { PUBLIC_WORD_WHERE } from '../dictionary/public-word.policy';
import { readExamSnapshotPayload } from '../exam/exam-snapshot.reader';
import { LEARNER_VIDEO_WHERE } from '../video/learner-video.service';

import { type ReportTargetType, truncateLabel } from './content-report.policy';

type Tx = Prisma.TransactionClient;

export type ReportTarget = {
  targetType: ReportTargetType;
  targetId: number;
  contentVersion: number;
  targetLabel: string;
};

export type ReportTargetRequest =
  | { targetType: 'word' | 'lesson' | 'video'; targetId: number }
  | { targetType: 'question'; attemptId: number; questionKey: string };

/**
 * The reported content when the caller may see it, otherwise null: the same
 * visibility rules as the word, lesson and video detail routes, and for a
 * question a finished attempt of the caller that contains it.
 */
export async function findReportTarget(
  tx: Tx,
  userId: number,
  request: ReportTargetRequest,
): Promise<ReportTarget | null> {
  if (request.targetType === 'question') {
    return findQuestion(tx, userId, request);
  }
  const { targetType, targetId } = request;
  const label = await findLabel(tx, targetType, targetId);
  if (label === null) return null;
  return {
    targetType,
    targetId,
    contentVersion: await publishedRevision(tx, targetType, targetId),
    targetLabel: truncateLabel(label),
  };
}

async function findLabel(
  tx: Tx,
  targetType: 'word' | 'lesson' | 'video',
  id: number,
): Promise<string | null> {
  switch (targetType) {
    case 'word': {
      const word = await tx.word.findFirst({
        where: { id, ...PUBLIC_WORD_WHERE },
        select: { hanzi: true },
      });
      return word?.hanzi ?? null;
    }
    case 'lesson': {
      const lesson = await tx.lesson.findFirst({
        where: buildAnyLessonReadyWhere({ id }),
        select: { title: true },
      });
      return lesson?.title ?? null;
    }
    case 'video': {
      const video = await tx.video.findFirst({
        where: { id, ...LEARNER_VIDEO_WHERE },
        select: { title: true },
      });
      return video?.title ?? null;
    }
  }
}

/**
 * The learner knows a review question by its attempt and key only: the review
 * route never returns `questionId`. Version and text come from the frozen
 * snapshot, so they are exactly what the learner saw.
 */
async function findQuestion(
  tx: Tx,
  userId: number,
  request: { attemptId: number; questionKey: string },
): Promise<ReportTarget | null> {
  const attempt = await tx.examAttempt.findFirst({
    where: {
      id: request.attemptId,
      userId,
      status: { in: ['submitted', 'timed_out'] },
    },
    select: { snapshot: { select: { payload: true } } },
  });
  if (!attempt?.snapshot) return null;
  const question = readExamSnapshotPayload(attempt.snapshot.payload)
    .sections.flatMap((section) => section.groups)
    .flatMap((group) => group.questions)
    .find((entry) => entry.key === request.questionKey);
  if (!question) return null;
  const live = await tx.question.findFirst({
    where: { id: question.questionId, ...PUBLIC_CONTENT_WHERE },
    select: { id: true },
  });
  return live === null
    ? null
    : {
        targetType: 'question',
        targetId: live.id,
        contentVersion: question.questionVersion,
        targetLabel: truncateLabel(question.content),
      };
}

/**
 * The CMS revision learners see now: the one of the last `<type>.published`
 * audit row (a later draft or approval is not live yet). 0 for content that
 * came from an importer and was never published through the CMS.
 */
async function publishedRevision(
  tx: Tx,
  targetType: 'word' | 'lesson' | 'video',
  targetId: number,
): Promise<number> {
  const published = await tx.auditLog.findFirst({
    where: {
      targetType,
      targetId: String(targetId),
      action: `${targetType}.published`,
    },
    orderBy: { id: 'desc' },
    select: { afterSummary: true },
  });
  const summary = published?.afterSummary;
  const revision =
    summary !== null && typeof summary === 'object' && !Array.isArray(summary)
      ? summary.revision
      : null;
  return typeof revision === 'number' ? revision : 0;
}
