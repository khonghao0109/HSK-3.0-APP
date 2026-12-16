import { z } from 'zod';

import { type Assignable, successEnvelope } from './auth-contract';
import type { components } from './backend-generated-types';

type Schemas = components['schemas'];

const documentState = z.object({
  type: z.enum(['terms', 'privacy']),
  status: z.enum(['accepted', 'pending', 'blocked', 'not_required']),
  version: z.string().nullable(),
  sha256: z.string().nullable(),
  effectiveAt: z.string().nullable(),
  deadline: z.string().nullable(),
});
const OPTIONAL_TYPES = ['analytics', 'marketing', 'pronunciation'] as const;
export const optionalConsent = z.object({ type: z.enum(OPTIONAL_TYPES), granted: z.boolean() });
const unknownConsent = z.object({ type: z.string().refine((type) => !(OPTIONAL_TYPES as readonly string[]).includes(type)) });
const consents = z.object({
  documents: z.array(documentState),
  // A server newer than this app may know more types: those are left out, not an error.
  optional: z.preprocess((list) => (Array.isArray(list) ? list.filter((entry) => !unknownConsent.safeParse(entry).success) : list), z.array(optionalConsent)),
});

export type DocumentConsentState = z.infer<typeof documentState>;
export type UserConsents = z.infer<typeof consents>;
export type AcceptDocumentsBody = Schemas['AcceptDocumentsDto'];

const contractMatchesOpenApi: [
  Assignable<UserConsents, Schemas['UserConsentsResponseDto']>,
  Assignable<Schemas['UserConsentsResponseDto'], UserConsents>,
] = [true, true];
void contractMatchesOpenApi;

export const parseUserConsents = (body: unknown) => successEnvelope(consents).parse(body).data;
