import { z } from 'zod';

import { backendEnvelope, backendPage } from '@/lib/api/backend-envelope';

// Server-only (Zod): the client components import types from here, never values.

const meaningSchema = z.object({
  en: z.string().nullable(),
  vi: z.string().nullable(),
});

/** One row of `GET /dictionary?query=` (docs/api/api.md §A.5). */
export const dictionarySearchItemSchema = z.object({
  id: z.number().int().positive(),
  hanzi: z.string(),
  pinyin: z.string(),
  pinyinTone: z.string().nullable(),
  meanings: z.array(meaningSchema),
  level: z.string().nullable(),
});

// Q196: licence and attribution feed the credit line of the word page.
const sourceSchema = z.object({
  name: z.string(),
  version: z.string(),
  license: z.string().nullable(),
  attribution: z.string().nullable(),
});

/**
 * The M2.6a word fields; `word` of the review routes (A.7b) adds only
 * `audio` (Q364), never `examples` or `related`.
 */
export const dictionaryWordBaseSchema = z.object({
  id: z.number().int().positive(),
  hanzi: z.string(),
  traditional: z.string().nullable(),
  pinyin: z.string(),
  pinyinTone: z.string().nullable(),
  example: z.string().nullable(),
  meanings: z.array(meaningSchema.extend({ order: z.number().int() })),
  levels: z.array(z.object({ code: z.string(), name: z.string() })),
  sources: z.array(sourceSchema),
});

/** M2.13c2: ready Word audio (id + format), never a URL; null otherwise. */
export const wordAudioSchema = z
  .object({
    mediaId: z.number().int().positive(),
    mimeType: z.string().nullable(),
    duration: z.number().nullable(),
  })
  .nullable();

/** A character with its approved Hán Việt and Kangxi radical (M3.4d). */
const wordCharacterSchema = z.object({
  hanzi: z.string(),
  hanViet: z.string().nullable(),
  strokeCount: z.number().int().nullable(),
  radical: z
    .object({
      hanzi: z.string(),
      hanViet: z.string().nullable(),
      strokeCount: z.number().int(),
    })
    .nullable(),
});

/** `GET /dictionary/words/:id` (M2.6a, M3.4b); fields the screen does not read are dropped. */
export const dictionaryWordDetailSchema = dictionaryWordBaseSchema.extend({
  audio: wordAudioSchema,
  examples: z.array(
    z.object({
      hanzi: z.string(),
      pinyin: z.string().nullable(),
      vi: z.string().nullable(),
      en: z.string().nullable(),
      source: sourceSchema,
    }),
  ),
  related: z.array(dictionarySearchItemSchema),
  hanViet: z.string().nullable(),
  characters: z.array(wordCharacterSchema),
});

export const dictionarySavedSchema = z.object({
  wordId: z.number().int().positive(),
  saved: z.boolean(),
});

export const backendDictionarySearchSchema = backendEnvelope(
  z.array(dictionarySearchItemSchema),
);
export const backendDictionaryWordSchema = backendEnvelope(
  dictionaryWordDetailSchema,
);
export const backendDictionarySavedSchema = backendEnvelope(
  dictionarySavedSchema,
);

/** One row of `GET /dictionary/saved-words` (Q481, A.5). */
const savedWordSchema = z.object({
  wordId: z.number().int().positive(),
  hanzi: z.string(),
  pinyin: z.string(),
  meaningVi: z.string().nullable(),
  levelCode: z.string().nullable(),
  audio: wordAudioSchema,
  savedAt: z.string(),
});

export const backendSavedWordsSchema = backendPage(savedWordSchema);

export type DictionarySearchItem = z.output<typeof dictionarySearchItemSchema>;

/** `GET /dictionary/translate?query=` (Q569): the "Bản dịch máy" card. */
export const dictionaryTranslationSchema = z.object({
  source: z.string(),
  target: z.string().min(1),
  sourceLang: z.string().nullable(),
  targetLang: z.enum(['zh-CN', 'vi']),
  pinyin: z.string().nullable(),
  words: z.array(
    z.object({
      id: z.number().int().positive(),
      hanzi: z.string(),
      pinyin: z.string(),
    }),
  ),
});

export const backendDictionaryTranslationSchema = backendEnvelope(
  dictionaryTranslationSchema,
);
export type DictionaryTranslation = z.output<
  typeof dictionaryTranslationSchema
>;
export type DictionaryWordDetail = z.output<typeof dictionaryWordDetailSchema>;

const pointSchema = z.tuple([z.number(), z.number()]);

const strokeSourceSchema = z.object({
  code: z.string(),
  name: z.string(),
  version: z.string(),
  license: z.string().nullable(),
  attribution: z.string().nullable(),
  referenceUrl: z.string().nullable(),
});

/** `GET /dictionary/characters/:hanzi` (M3.4d). */
export const backendDictionaryCharacterSchema = backendEnvelope(
  wordCharacterSchema.extend({
    strokes: z.array(z.string()).nullable(),
    medians: z.array(z.array(pointSchema)).nullable(),
    strokeSource: strokeSourceSchema.nullable(),
    entries: z.array(
      dictionarySearchItemSchema.extend({ audio: wordAudioSchema }),
    ),
    words: z.array(dictionarySearchItemSchema),
  }),
);
export type DictionaryCharacterDetail = z.output<
  typeof backendDictionaryCharacterSchema
>['data'];

/** `GET /dictionary/characters/strokes?hanzi=` (G2d): Make Me a Hanzi data. */
export const dictionaryStrokesSchema = z.object({
  characters: z.array(
    z.object({
      hanzi: z.string(),
      strokeCount: z.number().int().nullable(),
      strokes: z.array(z.string()).nullable(),
      medians: z.array(z.array(pointSchema)).nullable(),
      sourceCode: z.string().nullable(),
    }),
  ),
  sources: z.array(strokeSourceSchema),
});

export const backendDictionaryStrokesSchema = backendEnvelope(
  dictionaryStrokesSchema,
);
