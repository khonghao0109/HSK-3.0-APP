import { z } from 'zod';

import { type Assignable, successEnvelope } from './auth-contract';
import type { components } from './backend-generated-types';

type Schemas = components['schemas'];

/** `GET /review/overview`: home only shows how many cards are due today. */
const overview = z.object({ dueToday: z.number().int().min(0) });
export type ReviewDue = z.infer<typeof overview>;

const contractMatchesOpenApi: [
  Assignable<ReviewDue, Pick<Schemas['ReviewOverviewResponseDto'], keyof ReviewDue>>,
  Assignable<Schemas['ReviewOverviewResponseDto'], ReviewDue>,
] = [true, true];
void contractMatchesOpenApi;

export const parseReviewDue = (body: unknown) => successEnvelope(overview).parse(body).data;
