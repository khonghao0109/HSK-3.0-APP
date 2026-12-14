import type { DataSource, Prisma } from '@prisma/client';

import type {
  DictionaryRelatedWordDto,
  DictionaryWordCharacterDto,
  DictionaryWordDetailDto,
  DictionaryWordFullDetailDto,
  DictionaryWordSourceDto,
  ReviewWordDto,
} from './dto/dictionary-word-response.dto';
import {
  projectPublicWordAudio,
  PUBLIC_WORD_AUDIO_SELECT,
  PUBLIC_WORD_LEVELS,
} from './public-word.policy';

export const WORD_DETAIL_INCLUDE = {
  meanings: { orderBy: { meaningOrder: 'asc' } },
  wordLevels: PUBLIC_WORD_LEVELS,
  sources: {
    include: { dataSource: true },
    orderBy: [{ isPrimary: 'desc' }, { dataSourceId: 'asc' }],
  },
} as const satisfies Prisma.WordInclude;

export type WordDetailRecord = Prisma.WordGetPayload<{
  include: typeof WORD_DETAIL_INCLUDE;
}>;

function toSource(dataSource: DataSource): DictionaryWordSourceDto {
  return {
    name: dataSource.name,
    version: dataSource.version,
    license: dataSource.license,
    attribution: dataSource.attribution,
  };
}

/** Builds the public detail; the query already filtered and ordered rows. */
export function toWordDetail(word: WordDetailRecord): DictionaryWordDetailDto {
  return {
    id: word.id,
    hanzi: word.hanzi,
    traditional: word.traditional,
    pinyin: word.pinyin,
    pinyinTone: word.pinyinTone,
    example: word.example,
    meanings: word.meanings.map((meaning) => ({
      order: meaning.meaningOrder,
      en: meaning.meaningEn,
      vi: meaning.meaningVi,
      partOfSpeech: meaning.partOfSpeech,
      usage: meaning.usage,
      note: meaning.note,
    })),
    levels: word.wordLevels.map(({ level }) => ({
      code: level.code,
      name: level.name,
    })),
    sources: word.sources.map(({ dataSource }) => toSource(dataSource)),
  };
}

/** SRS review: the detail plus the word's own audio (Q364, replaces Q306's no-audio rule). */
export const WORD_REVIEW_INCLUDE = {
  ...WORD_DETAIL_INCLUDE,
  audio: { select: PUBLIC_WORD_AUDIO_SELECT },
} as const satisfies Prisma.WordInclude;

export type WordReviewRecord = Prisma.WordGetPayload<{
  include: typeof WORD_REVIEW_INCLUDE;
}>;

export function toReviewWord(word: WordReviewRecord): ReviewWordDto {
  return { ...toWordDetail(word), audio: projectPublicWordAudio(word.audio) };
}

/** `getWord` only: adds examples on top of the review include (Q364). */
export const WORD_FULL_INCLUDE = {
  ...WORD_DETAIL_INCLUDE,
  audio: { select: PUBLIC_WORD_AUDIO_SELECT },
  examples: {
    where: {
      status: 'published',
      deletedAt: null,
      dataSourceId: { not: null },
    },
    include: { dataSource: true },
    orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }],
  },
} as const satisfies Prisma.WordInclude;

export type WordFullRecord = Prisma.WordGetPayload<{
  include: typeof WORD_FULL_INCLUDE;
}>;

export function toWordFullDetail(
  word: WordFullRecord,
  related: DictionaryRelatedWordDto[],
  characters: DictionaryWordCharacterDto[],
): DictionaryWordFullDetailDto {
  return {
    ...toWordDetail(word),
    audio: projectPublicWordAudio(word.audio),
    examples: word.examples.flatMap(({ dataSource, ...example }) =>
      dataSource
        ? [
            {
              hanzi: example.hanzi,
              pinyin: example.pinyin,
              vi: example.translationVi,
              en: example.translationEn,
              source: toSource(dataSource),
              audio: null,
            },
          ]
        : [],
    ),
    related,
    hanViet: word.hanViet,
    characters,
  };
}
