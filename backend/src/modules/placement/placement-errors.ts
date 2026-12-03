import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

/** M2.3a: error codes of A.6b (docs/product/placement-spec.md §4.7). */
export const PLACEMENT_ERROR_CODES = {
  disabled: 'PLACEMENT_DISABLED',
  notFound: 'PLACEMENT_NOT_FOUND',
  answerInvalid: 'PLACEMENT_ANSWER_INVALID',
  questionMismatch: 'PLACEMENT_QUESTION_MISMATCH',
  notInProgress: 'PLACEMENT_NOT_IN_PROGRESS',
  expired: 'PLACEMENT_EXPIRED',
  bankUnavailable: 'PLACEMENT_BANK_UNAVAILABLE',
  idempotencyKeyReused: 'IDEMPOTENCY_KEY_REUSED',
  notCompleted: 'PLACEMENT_NOT_COMPLETED',
  alreadyApplied: 'PLACEMENT_ALREADY_APPLIED',
  goalChanged: 'PLACEMENT_GOAL_CHANGED',
  goalRequired: 'PLACEMENT_GOAL_REQUIRED',
  notApplicable: 'PLACEMENT_NOT_APPLICABLE',
} as const;

export const placementDisabled = () =>
  new NotFoundException({
    code: PLACEMENT_ERROR_CODES.disabled,
    message: 'Placement is not available.',
  });

/** Another learner's attempt answers exactly like a missing one. */
export const placementNotFound = () =>
  new NotFoundException({
    code: PLACEMENT_ERROR_CODES.notFound,
    message: 'Placement attempt was not found.',
  });

export const placementAnswerInvalid = (field: string) =>
  new BadRequestException({
    code: PLACEMENT_ERROR_CODES.answerInvalid,
    message: 'Answer does not match the question.',
    field,
  });

export const placementQuestionMismatch = (current: unknown) =>
  new ConflictException({
    code: PLACEMENT_ERROR_CODES.questionMismatch,
    message: 'This is not the question waiting for an answer.',
    current,
  });

export const placementNotInProgress = () =>
  new ConflictException({
    code: PLACEMENT_ERROR_CODES.notInProgress,
    message: 'Placement attempt is no longer in progress.',
  });

export const placementExpired = () =>
  new ConflictException({
    code: PLACEMENT_ERROR_CODES.expired,
    message: 'Placement attempt expired.',
  });

export const placementBankUnavailable = () =>
  new ConflictException({
    code: PLACEMENT_ERROR_CODES.bankUnavailable,
    message: 'Not enough placement questions are published.',
  });

export const placementIdempotencyKeyReused = () =>
  new ConflictException({
    code: PLACEMENT_ERROR_CODES.idempotencyKeyReused,
    message: 'Idempotency key was already used for another request.',
  });

/** Result, review and apply exist only for a `completed` attempt (§4.4, Q378). */
export const placementNotCompleted = () =>
  new ConflictException({
    code: PLACEMENT_ERROR_CODES.notCompleted,
    message: 'Placement attempt is not completed.',
  });

export const placementAlreadyApplied = () =>
  new ConflictException({
    code: PLACEMENT_ERROR_CODES.alreadyApplied,
    message: 'This placement result was already applied.',
  });

export const placementGoalChanged = () =>
  new ConflictException({
    code: PLACEMENT_ERROR_CODES.goalChanged,
    message: 'The active goal changed; reload the result.',
  });

export const placementGoalRequired = () =>
  new ConflictException({
    code: PLACEMENT_ERROR_CODES.goalRequired,
    message: 'Set a learning goal before applying the result.',
  });

/** Q374, Q384: on a textbook course the result is for reference only. */
export const placementNotApplicable = () =>
  new ConflictException({
    code: PLACEMENT_ERROR_CODES.notApplicable,
    message: 'A textbook course does not take the placement result.',
  });
