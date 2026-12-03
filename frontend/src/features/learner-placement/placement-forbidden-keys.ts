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
