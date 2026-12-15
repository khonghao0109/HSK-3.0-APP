import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import {
  ContentReportCategory,
  ContentReportOutcome,
  ContentReportStatus,
} from '@prisma/client';

/** Q519: where a learner can report from. A subset of `ContentEntityType`. */
export const REPORT_TARGET_TYPES = [
  'word',
  'lesson',
  'question',
  'video',
] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

export const REPORT_CATEGORIES = Object.values(ContentReportCategory);
export const REPORT_STATUSES = Object.values(ContentReportStatus);
export const REPORT_OUTCOMES = Object.values(ContentReportOutcome);
export const REPORT_PRIORITIES = ['high', 'normal'] as const;
export type ReportPriority = (typeof REPORT_PRIORITIES)[number];

/**
 * Q519 §1: the categories each content takes. Published in openapi.json as
 * `x-categories-by-target`; web and mobile test their own copy against it.
 */
export const CATEGORIES_BY_TARGET: Record<
  ReportTargetType,
  readonly ContentReportCategory[]
> = {
  word: [
    'wrong_meaning',
    'wrong_pinyin',
    'audio_problem',
    'inappropriate',
    'copyright',
    'other',
  ],
  lesson: [
    'wrong_meaning',
    'wrong_pinyin',
    'audio_problem',
    'wrong_answer',
    'inappropriate',
    'copyright',
    'other',
  ],
  question: [
    'wrong_meaning',
    'audio_problem',
    'wrong_answer',
    'inappropriate',
    'copyright',
    'other',
  ],
  video: ['audio_problem', 'inappropriate', 'copyright', 'other'],
};

export const HIGH_PRIORITY_CATEGORIES: readonly ContentReportCategory[] = [
  'inappropriate',
  'wrong_answer',
  'copyright',
];
export const OPEN_STATUSES: ContentReportStatus[] = ['new', 'in_progress'];

export const REPORT_TEXT_MAX_LENGTH = 1_000;
/** Reports a learner can send in one day of Viet Nam. */
export const DAILY_REPORT_LIMIT = 10;
const APPEAL_WINDOW_MS = 30 * 86_400_000;
const LABEL_MAX_CHARACTERS = 200;

export function isHighPriority(category: ContentReportCategory): boolean {
  return HIGH_PRIORITY_CATEGORIES.includes(category);
}

export function priorityOf(category: ContentReportCategory): ReportPriority {
  return isHighPriority(category) ? 'high' : 'normal';
}

export function isOpen(status: ContentReportStatus): boolean {
  return OPEN_STATUSES.includes(status);
}

/** Last instant an appeal is accepted. */
export function appealUntil(closedAt: Date): Date {
  return new Date(closedAt.getTime() + APPEAL_WINDOW_MS);
}

/** Content name kept with the report: one line, at most 200 characters. */
export function truncateLabel(text: string): string {
  const characters = [...text.replace(/\s+/gu, ' ').trim()];
  return characters.length <= LABEL_MAX_CHARACTERS
    ? characters.join('')
    : `${characters.slice(0, LABEL_MAX_CHARACTERS - 1).join('')}…`;
}

export const TRANSITION_STATUSES = [
  'in_progress',
  'resolved',
  'rejected',
] as const;

export type ReportTransition = {
  status: (typeof TRANSITION_STATUSES)[number];
  outcome?: ContentReportOutcome;
  reply?: string;
};

/**
 * `rejected` is what the learner reads as "Không phải lỗi". A duplicate is a
 * real error handled under another report, so it closes as `resolved`.
 */
const OUTCOMES_OF: Record<
  ReportTransition['status'],
  readonly ContentReportOutcome[]
> = {
  in_progress: [],
  resolved: ['fixed', 'removed', 'duplicate'],
  rejected: ['not_an_error', 'cannot_reproduce'],
};

export function assertTransition(input: ReportTransition): void {
  const { status, outcome, reply } = input;
  const allowed = OUTCOMES_OF[status];
  const validOutcome =
    status === 'in_progress'
      ? outcome === undefined
      : outcome !== undefined && allowed.includes(outcome);
  if (!validOutcome) {
    throw transitionInvalid(
      'outcome',
      allowed.length === 0
        ? 'Claiming a report takes no outcome.'
        : `Expected one of: ${allowed.join(', ')}.`,
    );
  }
  if (status === 'in_progress' && reply !== undefined) {
    throw transitionInvalid('reply', 'Claiming a report takes no reply.');
  }
  if (status === 'rejected' && reply === undefined) {
    throw transitionInvalid('reply', 'Rejecting a report needs a reply.');
  }
}

function transitionInvalid(field: string, message: string) {
  return new BadRequestException({
    code: 'CONTENT_REPORT_TRANSITION_INVALID',
    message,
    field,
  });
}

export function reportNotFound(): NotFoundException {
  return new NotFoundException({
    code: 'CONTENT_REPORT_NOT_FOUND',
    message: 'Content report was not found.',
  });
}

/**
 * One answer for every reason (missing, draft, deleted, a question outside the
 * caller's finished attempts), so it cannot be used to probe content.
 */
export function reportTargetNotFound(): NotFoundException {
  return new NotFoundException({
    code: 'CONTENT_REPORT_TARGET_NOT_FOUND',
    message: 'Content was not found.',
  });
}

export function descriptionRequired(): BadRequestException {
  return new BadRequestException({
    code: 'CONTENT_REPORT_DESCRIPTION_REQUIRED',
    message: 'Category "other" needs a description.',
    field: 'description',
  });
}

export function categoryNotAllowed(
  targetType: ReportTargetType,
): BadRequestException {
  return new BadRequestException({
    code: 'CONTENT_REPORT_CATEGORY_NOT_ALLOWED',
    message: `Expected one of: ${CATEGORIES_BY_TARGET[targetType].join(', ')}.`,
    field: 'category',
  });
}

export function dailyLimitReached(): HttpException {
  return new HttpException(
    {
      code: 'CONTENT_REPORT_DAILY_LIMIT',
      message: `At most ${DAILY_REPORT_LIMIT} content reports a day.`,
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );
}

/** Another admin already moved it, or it is not in the expected state. */
export function stateConflict(message: string): ConflictException {
  return new ConflictException({
    code: 'CONTENT_REPORT_STATE_CONFLICT',
    message,
  });
}

export function alreadyAppealed(): ConflictException {
  return new ConflictException({
    code: 'CONTENT_REPORT_ALREADY_APPEALED',
    message: 'A content report can be appealed once.',
  });
}

export function appealExpired(): ConflictException {
  return new ConflictException({
    code: 'CONTENT_REPORT_APPEAL_EXPIRED',
    message: 'The 30-day appeal window has passed.',
  });
}
