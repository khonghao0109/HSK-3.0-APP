import { FORBIDDEN_KEYS } from '../learner-exam/exam-forbidden-keys';

/**
 * R1/R11: never in a placement response while the attempt runs, same list as
 * `backend/test/placement.e2e-spec.ts`. Zod-free so e2e can import it too.
 */
export const PLACEMENT_FORBIDDEN_KEYS: readonly string[] = [
  ...FORBIDDEN_KEYS,
  'rung',
  'levelId',
  'levelCode',
  'score',
  'correctCount',
  'recommendedLevelId',
  'detailSnapshot',
  'seed',
];

/** `result` and `latest-result` show `correctCount` on purpose (§4.4). */
export const PLACEMENT_RESULT_FORBIDDEN_KEYS: readonly string[] =
  PLACEMENT_FORBIDDEN_KEYS.filter((key) => key !== 'correctCount');

/**
 * `review` (Q378) may carry the key of a `completed` attempt; the ladder
 * state and the bank identity of a question still never leave the server.
 */
export const PLACEMENT_REVIEW_FORBIDDEN_KEYS: readonly string[] = [
  'detailSnapshot',
  'seed',
  'rung',
  'levelId',
  'levelCode',
  'score',
  'recommendedLevelId',
  'contentHash',
  'questionId',
  'questionVersion',
];
