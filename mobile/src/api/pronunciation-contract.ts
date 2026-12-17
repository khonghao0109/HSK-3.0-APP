/** The tones of one recorded word (api.md A.17). */
import { z } from 'zod';

import { type Assignable, successEnvelope } from './auth-contract';
import type { components } from './backend-generated-types';

type Schemas = components['schemas'];

const syllable = z.object({
  hanzi: z.string(),
  pinyin: z.string(),
  expectedTone: z.number(),
  acceptedTones: z.array(z.number()),
  heardTone: z.number().nullable(),
  verdict: z.enum(['correct', 'close', 'wrong', 'uncertain']),
  initialFinal: z.literal('not_scored'),
});
const assessment = z.object({ wordId: z.number(), experimental: z.boolean(), syllables: z.array(syllable) });

export type PronunciationSyllable = z.infer<typeof syllable>;
export type PronunciationAssessment = z.infer<typeof assessment>;

const contractMatchesOpenApi: [
  Assignable<PronunciationAssessment, Schemas['PronunciationAssessmentDto']>,
  Assignable<Schemas['PronunciationAssessmentDto'], PronunciationAssessment>,
  Assignable<PronunciationSyllable, Schemas['PronunciationSyllableDto']>,
  Assignable<Schemas['PronunciationSyllableDto'], PronunciationSyllable>,
] = [true, true, true, true];
void contractMatchesOpenApi;

export const parsePronunciationAssessment = (body: unknown) => successEnvelope(assessment).parse(body).data;
