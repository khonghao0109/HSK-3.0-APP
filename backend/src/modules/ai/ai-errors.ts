import {
  ConflictException,
  HttpException,
  HttpStatus,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';

/** M7.4c3: error codes of the AI routes (docs/ai/chat-spec.md §1.2, §6.1). */
export const AI_ERROR_CODES = {
  notAvailable: 'AI_CHAT_NOT_AVAILABLE',
  conversationNotFound: 'AI_CONVERSATION_NOT_FOUND',
  contextNotFound: 'AI_CONTEXT_NOT_FOUND',
  turnInProgress: 'AI_TURN_IN_PROGRESS',
  eventReused: 'AI_EVENT_REUSED',
  blockedDuringExam: 'AI_CHAT_BLOCKED_DURING_EXAM',
  contextNotAllowed: 'AI_CONTEXT_NOT_ALLOWED',
  tutorDisabled: 'AI_TUTOR_DISABLED',
  rateLimited: 'AI_RATE_LIMITED',
  dailyQuotaExceeded: 'AI_DAILY_QUOTA_EXCEEDED',
  disabled: 'AI_DISABLED',
  providerBusy: 'AI_PROVIDER_BUSY',
} as const;

/** Flag off and "no access" answer alike, so the feature stays invisible. */
export const aiChatNotAvailable = () =>
  new NotFoundException({
    code: AI_ERROR_CODES.notAvailable,
    message: 'AI chat is not available.',
  });

/** Another learner's conversation answers exactly like a missing one. */
export const aiConversationNotFound = () =>
  new NotFoundException({
    code: AI_ERROR_CODES.conversationNotFound,
    message: 'Conversation was not found.',
  });

/**
 * chat-spec §6.1: the attempt or question a context names. Another learner's
 * attempt answers exactly like a missing one.
 */
export const aiContextNotFound = () =>
  new NotFoundException({
    code: AI_ERROR_CODES.contextNotFound,
    message: 'The attempt or question was not found.',
  });

/** No domain code in the spec: the envelope falls back to `NOT_FOUND`. */
export const aiMessageNotFound = () =>
  new NotFoundException('Message was not found.');

/** Q393: only an active account can be put on the allow list. */
export const aiAccessUserNotActive = () =>
  new ConflictException({
    code: 'USER_NOT_ACTIVE',
    message: 'AI chat access can only be granted to an active user.',
  });

/** chat-spec §4: the same `clientEventId` is still being answered. */
export const aiTurnInProgress = () =>
  new ConflictException({
    code: AI_ERROR_CODES.turnInProgress,
    message: 'This message is still being answered.',
  });

/** chat-spec §4: the id came back with other content, or its answer is gone. */
export const aiEventReused = () =>
  new ConflictException({
    code: AI_ERROR_CODES.eventReused,
    message: 'This clientEventId was already used.',
  });

/** chat-spec §2.1 rule 5. */
export const aiBlockedDuringExam = () =>
  new ConflictException({
    code: AI_ERROR_CODES.blockedDuringExam,
    message: 'AI chat is not available during a mock exam.',
  });

export const aiContextNotAllowed = () =>
  new UnprocessableEntityException({
    code: AI_ERROR_CODES.contextNotAllowed,
    message: 'This context cannot be used here.',
  });

/** Q391: the learner switched the AI tutor off. */
export const aiTutorDisabled = () =>
  new UnprocessableEntityException({
    code: AI_ERROR_CODES.tutorDisabled,
    message: 'The AI tutor is switched off.',
  });

export const aiRateLimited = () =>
  new HttpException(
    {
      code: AI_ERROR_CODES.rateLimited,
      message: 'Too many messages. Try again in a minute.',
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );

/** `resetsAt` becomes `error.details.resetsAt`. */
export const aiDailyQuotaExceeded = (resetsAt: Date) =>
  new HttpException(
    {
      code: AI_ERROR_CODES.dailyQuotaExceeded,
      message: 'The daily number of AI chat turns is used up.',
      resetsAt,
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );

/** chat-spec §5: the kill switch in the database. The turn is never charged. */
export const aiDisabled = () =>
  new ServiceUnavailableException({
    code: AI_ERROR_CODES.disabled,
    message: 'AI chat is switched off for now.',
  });

/** chat-spec §5: the shared provider budget. The turn is never charged. */
export const aiProviderBusy = (
  retry: { retryAt?: Date; retryAfterSeconds?: number } = {},
) =>
  new ServiceUnavailableException({
    code: AI_ERROR_CODES.providerBusy,
    message: 'The AI assistant is busy. Your turn was not charged.',
    ...retry,
  });
