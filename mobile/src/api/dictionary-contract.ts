import { z } from 'zod';

import { type Assignable, successEnvelope } from './auth-contract';
import type { components } from './backend-generated-types';

type Schemas = components['schemas'];

/** `GET /dictionary/words/:id` (A.5, public): only what the Từ vựng unit reads (web lesson-topic-contract.ts). */
const wordDetail = z.object({
  example: z.string().nullable(),
  meanings: z.array(z.object({ vi: z.string().nullable(), partOfSpeech: z.string().nullable().default(null) })),
  examples: z.array(z.object({ hanzi: z.string(), pinyin: z.string().nullable(), vi: z.string().nullable() })),
});
export type WordDetail = z.infer<typeof wordDetail>;

/** `GET /dictionary/words/:id/save` (A.5). */
const wordSaved = z.object({ saved: z.boolean() });
/** `POST /dictionary/words/:id/save`: a replay and an already saved word answer `saved: true` too. */
const saveResult = z.object({ saved: z.literal(true) });

const contractMatchesOpenApi: [
  Assignable<Schemas['DictionaryWordFullDetailDto'], WordDetail>,
  Assignable<Schemas['DictionaryWordSavedDto'], z.infer<typeof wordSaved>>,
  Assignable<z.infer<typeof saveResult>, Pick<Schemas['DictionaryWordSaveResultDto'], 'saved'>>,
] = [true, true, true];
void contractMatchesOpenApi;

export const parseWordDetail = (body: unknown) => successEnvelope(wordDetail).parse(body).data;
export const parseWordSaved = (body: unknown) => successEnvelope(wordSaved).parse(body).data;
export const parseSaveResult = (body: unknown) => successEnvelope(saveResult).parse(body).data;
