/**
 * The A.9d calls of the mock exam, straight to the backend through the session (M7.7c Pha E). The
 * caller owns every idempotency key, and it goes in the JSON body: these routes read no header.
 */
import { ContractError, requestJson } from '../api/client';
import {
  type ExamAnswer,
  type ExamAnswerRow,
  type ExamSkill,
  parseExamAnswerConflict,
  parseExamAnswerSave,
  parseExamAttempt,
  parseExamAttempts,
  parseExamGrants,
  parseExamResult,
  parseExamReview,
  parseExamSubmit,
  parseExamTestAt,
  parseExamTests,
} from '../api/exam-contract';
import type { components } from '../api/backend-generated-types';
import { ApiError, NetworkError, type AuthSession } from '../auth/session';
import { placementFailure, type PlacementFailure } from '../placement/placement-api';

type Requester = Pick<AuthSession, 'request'>;
type Schemas = components['schemas'];

export type ExamListQuery = { levelCode?: string | null; skill?: ExamSkill | null; sort?: 'newest' | 'oldest' | 'score'; page?: number; limit?: number };
/** `answer` is `unknown` in openapi.json; the other fields follow the DTO. `expectedVersion` null: no row yet. */
export type ExamSaveBody = Omit<Schemas['SaveExamAnswerBodyDto'], 'answer'> & { answer: ExamAnswer | null };

/** Only the filters that are set; the server defaults are newest, page 1, 20 a page (`limit`: 100 at most). */
export function listTests(session: Requester, query: ExamListQuery) {
  const pairs = (['levelCode', 'skill', 'sort', 'page', 'limit'] as const).flatMap((name) => {
    const value = query[name];
    return value === undefined || value === null ? [] : [`${name}=${encodeURIComponent(value)}`];
  });
  return requestJson(session, `/exam/tests${pairs.length ? `?${pairs.join('&')}` : ''}`, parseExamTests);
}

/** The intro and `at`, the server time of the reply. */
export const readTest = (session: Requester, testId: number) => requestJson(session, `/exam/tests/${testId}`, parseExamTestAt);

/** Creates the attempt (201) or answers the live one (200). */
export const startAttempt = (session: Requester, testId: number, idempotencyKey: string) =>
  requestJson(session, `/exam/tests/${testId}/attempts`, parseExamAttempt, { method: 'POST', body: { idempotencyKey } satisfies Schemas['StartExamAttemptDto'] });

/** Past the deadline and its grace this read is what closes the attempt: it answers `timed_out`. */
export const readAttempt = (session: Requester, attemptId: number, signal?: AbortSignal) =>
  requestJson(session, `/exam/attempts/${attemptId}`, parseExamAttempt, signal && { signal });

/** `409 EXAM_ANSWER_VERSION_CONFLICT` with the row that won (null: the question has no row). */
export class ExamAnswerConflict extends ApiError {
  constructor(readonly current: ExamAnswerRow | null) {
    super(409, 'EXAM_ANSWER_VERSION_CONFLICT');
    this.name = 'ExamAnswerConflict';
  }
}

export async function saveAnswer(session: Requester, attemptId: number, questionKey: string, body: ExamSaveBody) {
  const path = `/exam/attempts/${attemptId}/answers/${questionKey}`;
  // `requestJson` keeps only the code of an error body; the conflict also needs `details.current`.
  let refusal: Promise<unknown> | null = null;
  const watched: Requester = {
    request: async (...args) => {
      const response = await session.request(...args);
      if (response.status === 409) refusal = response.clone().json().catch(() => null);
      return response;
    },
  };
  try {
    return await requestJson(watched, path, parseExamAnswerSave, { method: 'PUT', body });
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== 'EXAM_ANSWER_VERSION_CONFLICT') throw error;
    let current: ExamAnswerRow | null;
    try {
      current = parseExamAnswerConflict(await refusal);
    } catch {
      throw new ContractError(path);
    }
    throw new ExamAnswerConflict(current);
  }
}

/** A resend with the same key answers the same submit (`replayed`). The reply has no score. */
export const submitAttempt = (session: Requester, attemptId: number, idempotencyKey: string) =>
  requestJson(session, `/exam/attempts/${attemptId}/submit`, parseExamSubmit, { method: 'POST', body: { idempotencyKey } satisfies Schemas['SubmitExamAttemptDto'] });

/** Signed URLs for every media of the paper, valid five minutes at most; 30 calls a minute. */
export const readGrants = (session: Requester, attemptId: number) => requestJson(session, `/exam/attempts/${attemptId}/media-grants`, parseExamGrants);

export const readResult = (session: Requester, attemptId: number) => requestJson(session, `/exam/attempts/${attemptId}/result`, parseExamResult);

/** Answer key and explanations; `409 EXAM_ATTEMPT_NOT_TERMINAL` while the attempt is still open. */
export const readReview = (session: Requester, attemptId: number) => requestJson(session, `/exam/attempts/${attemptId}/review`, parseExamReview);

/** Q224: the history comes 20 a page. */
export const EXAM_HISTORY_LIMIT = 20;
/** Finished attempts, newest first; `levelCode` only when a level is chosen. */
export const listAttempts = (session: Requester, { page, levelCode }: { page: number; levelCode?: string | null }) =>
  requestJson(session, `/exam/attempts?page=${page}&limit=${EXAM_HISTORY_LIMIT}${levelCode ? `&levelCode=${encodeURIComponent(levelCode)}` : ''}`, parseExamAttempts);

export type ExamFailure = PlacementFailure & {
  /** null: no HTTP answer was read. */
  status: number | null;
  /** No answer arrived at all: the one case where a start key is kept for the retry. */
  network: boolean;
};

export const examFailure = (error: unknown): ExamFailure => ({
  ...placementFailure(error),
  status: error instanceof ApiError ? error.status : null,
  network: error instanceof NetworkError,
});
