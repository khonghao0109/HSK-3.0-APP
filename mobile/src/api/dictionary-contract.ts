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

/** A row of `GET /dictionary` and of the word page's "Từ liên quan" (A.5, the same shape). */
const searchItem = z.object({
  id: z.number().int().positive(),
  hanzi: z.string().min(1),
  pinyin: z.string(),
  pinyinTone: z.string().nullable(),
  meanings: z.array(z.object({ en: z.string().nullable(), vi: z.string().nullable() })),
  level: z.string().nullable(),
});
export type SearchItem = z.infer<typeof searchItem>;

const source = z.object({ name: z.string(), version: z.string(), license: z.string().nullable(), attribution: z.string().nullable() });
export type WordSource = z.infer<typeof source>;

/** A character with its approved Hán Việt and its Kangxi radical (M3.4d). */
const character = z.object({
  hanzi: z.string().min(1),
  hanViet: z.string().nullable(),
  strokeCount: z.number().int().nullable(),
  radical: z.object({ hanzi: z.string(), hanViet: z.string().nullable(), strokeCount: z.number().int() }).nullable(),
});
export type HanziInfo = z.infer<typeof character>;

// M2.13c2: never a URL; the bytes come through a media grant.
const audio = z.object({ mediaId: z.number().int().positive(), mimeType: z.string().nullable(), duration: z.number().nullable() }).nullable();

/** The whole `GET /dictionary/words/:id`, for the word page: `wordDetail` and the rest of the route. */
const wordPage = wordDetail.extend({
  id: z.number().int().positive(),
  hanzi: z.string().min(1),
  traditional: z.string().nullable(),
  pinyin: z.string(),
  pinyinTone: z.string().nullable(),
  levels: z.array(z.object({ code: z.string(), name: z.string() })),
  sources: z.array(source),
  audio,
  examples: z.array(wordDetail.shape.examples.element.extend({ source })),
  related: z.array(searchItem),
  hanViet: z.string().nullable(),
  characters: z.array(character),
});
export type WordPage = z.infer<typeof wordPage>;

/** `GET /dictionary/characters/:hanzi` (M3.4d). */
const characterPage = character.extend({
  strokes: z.array(z.string()).nullable(),
  medians: z.array(z.array(z.array(z.number()).length(2))).nullable(),
  strokeSource: z
    .object({ code: z.string(), name: z.string(), license: z.string().nullable(), attribution: z.string().nullable(), referenceUrl: z.string().nullable() })
    .nullable(),
  entries: z.array(searchItem.extend({ audio })),
  words: z.array(searchItem),
});
export type CharacterPage = z.infer<typeof characterPage>;

/** `GET /dictionary/words/:id/save` (A.5). */
const wordSaved = z.object({ saved: z.boolean() });
/** `POST /dictionary/words/:id/save`: a replay and an already saved word answer `saved: true` too. */
const saveResult = z.object({ saved: z.literal(true) });

/** `GET /dictionary/translate` (Q569): Google Dịch's translation for a query with no entry. */
const translation = z.object({
  source: z.string(),
  target: z.string().min(1),
  sourceLang: z.string().nullable(),
  targetLang: z.enum(['zh-CN', 'vi']),
  pinyin: z.string().nullable(),
  words: z.array(z.object({ id: z.number().int().positive(), hanzi: z.string().min(1), pinyin: z.string() })),
});
export type Translation = z.infer<typeof translation>;

const contractMatchesOpenApi: [
  // openapi.json leaves `GET /dictionary` untyped; its rows are the related-word shape (A.5).
  Assignable<Schemas['DictionaryRelatedWordDto'], SearchItem>,
  Assignable<Schemas['DictionaryWordFullDetailDto'], WordPage>,
  Assignable<Schemas['DictionaryWordFullDetailDto'], WordDetail>,
  Assignable<Schemas['DictionaryCharacterDetailDto'], CharacterPage>,
  Assignable<Schemas['DictionaryWordSavedDto'], z.infer<typeof wordSaved>>,
  Assignable<z.infer<typeof saveResult>, Pick<Schemas['DictionaryWordSaveResultDto'], 'saved'>>,
  Assignable<Schemas['DictionaryTranslationDto'], Translation>,
] = [true, true, true, true, true, true, true];
void contractMatchesOpenApi;

export const parseWordDetail = (body: unknown) => successEnvelope(wordDetail).parse(body).data;
export const parseSearchResults = (body: unknown) => successEnvelope(z.array(searchItem)).parse(body).data;
export const parseWordPage = (body: unknown) => successEnvelope(wordPage).parse(body).data;
export const parseCharacterPage = (body: unknown) => successEnvelope(characterPage).parse(body).data;
export const parseWordSaved = (body: unknown) => successEnvelope(wordSaved).parse(body).data;
export const parseTranslation = (body: unknown) => successEnvelope(translation).parse(body).data;
export const parseSaveResult = (body: unknown) => successEnvelope(saveResult).parse(body).data;
