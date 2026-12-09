import { z } from 'zod';

import { type Assignable, successEnvelope } from './auth-contract';
import type { components } from './backend-generated-types';

type Dto = components['schemas']['LessonActivityAttemptDto'];

/**
 * `POST /learning/exercises/:id/attempts` (A.7): only what the player shows. `isCorrect` is null only
 * for speaking_repeat, which never reaches learners. An unreadable `correctAnswer` is dropped, and so is an
 * unreadable `attemptId`: it only names the attempt for "Hỏi AI" (chat-spec §6.1), the player works without it.
 */
const attempt = z.object({
  attemptId: z.number().int().positive().optional().catch(undefined),
  isCorrect: z.boolean(),
  explanation: z.string().nullable(),
  correctAnswer: z
    .union([
      z.object({ optionId: z.string() }),
      z.object({ acceptedTexts: z.array(z.string()).min(1) }),
      z.object({ tokenIds: z.array(z.string()).min(1) }),
    ])
    .optional()
    .catch(undefined),
});
export type Attempt = z.infer<typeof attempt>;

const contractMatchesOpenApi: [Assignable<Pick<Attempt, 'explanation'>, Pick<Dto, 'explanation'>>, Assignable<Attempt['isCorrect'], Dto['isCorrect']>, Assignable<Dto['attemptId'], Attempt['attemptId']>] = [true, true, true];
void contractMatchesOpenApi;

export const parseAttempt = (body: unknown) => successEnvelope(attempt).parse(body).data;
