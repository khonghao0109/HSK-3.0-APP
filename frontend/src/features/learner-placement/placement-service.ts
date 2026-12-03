import 'server-only';

import type { z } from 'zod';

import { firstForbiddenKey } from '@/features/learner-exam/exam-forbidden-keys';
import { backend } from '@/lib/api/server-backend';

import {
  placementLatestResultEnvelopeSchema,
  placementReviewEnvelopeSchema,
} from './placement-contract';
import {
  PLACEMENT_RESULT_FORBIDDEN_KEYS,
  PLACEMENT_REVIEW_FORBIDDEN_KEYS,
} from './placement-forbidden-keys';
import type {
  PlacementResult,
  PlacementReview,
} from './placement-result-model';

// Server-page reads of A.6b, with the same allow-lists as the BFF routes.

async function read<T>(
  token: string,
  path: string,
  schema: z.ZodType<{ success: true; data: T }>,
  forbidden: readonly string[],
): Promise<T> {
  const raw = await backend.request(path, { token });
  const leaked = firstForbiddenKey(raw, forbidden);
  if (leaked !== null) {
    throw new Error(`placement response carries a forbidden key: ${leaked}`);
  }
  return schema.parse(raw).data;
}

/** The newest `completed` attempt of the learner, or null (§4.4). */
export function getLatestPlacementResult(
  token: string,
): Promise<PlacementResult | null> {
  return read(
    token,
    '/api/v1/onboarding/placements/latest-result',
    placementLatestResultEnvelopeSchema,
    PLACEMENT_RESULT_FORBIDDEN_KEYS,
  );
}

/** Q378: every question of a `completed` attempt with its key. */
export function getPlacementReview(
  token: string,
  id: number,
): Promise<PlacementReview> {
  return read(
    token,
    `/api/v1/onboarding/placements/${String(id)}/review`,
    placementReviewEnvelopeSchema,
    PLACEMENT_REVIEW_FORBIDDEN_KEYS,
  );
}
