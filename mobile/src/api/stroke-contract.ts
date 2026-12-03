import { z } from 'zod';

import { type Assignable, successEnvelope } from './auth-contract';
import type { components } from './backend-generated-types';

type Schemas = components['schemas'];

/** `GET /dictionary/characters/strokes`: the part the writing board draws and credits. */
const strokes = z.object({
  characters: z.array(
    z.object({
      hanzi: z.string(),
      strokes: z.array(z.string()).nullable(),
      medians: z.array(z.array(z.array(z.number()).length(2))).nullable(),
    }),
  ),
  sources: z.array(
    z.object({
      code: z.string(),
      name: z.string().nullable(),
      license: z.string().nullable(),
      attribution: z.string().nullable(),
      referenceUrl: z.string().nullable(),
    }),
  ),
});
export type CharacterStrokes = z.infer<typeof strokes>;

const contractMatchesOpenApi: [Assignable<Schemas['CharacterStrokesResponseDto'], CharacterStrokes>] = [true];
void contractMatchesOpenApi;

export const parseCharacterStrokes = (body: unknown) => successEnvelope(strokes).parse(body).data;
