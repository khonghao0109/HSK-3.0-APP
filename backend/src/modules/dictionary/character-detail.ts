import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ValidationError } from 'class-validator';

import { createSafeValidationException } from '../../common/validation/safe-validation-exception.factory';
import type { DictionaryWordCharacterDto } from './dto/dictionary-word-response.dto';
import {
  MIN_PUBLIC_LEVEL_ORDER_SQL,
  PUBLIC_WORD_SQL,
} from './public-word.policy';

/** "Từ chứa chữ …" of the Hán tự page: the mockup shows four; a common character has hundreds. */
export const CHARACTER_WORDS_LIMIT = 20;

const HAN = /^\p{Script=Han}$/u;

export const CHARACTER_INFO_SELECT = {
  hanzi: true,
  hanViet: true,
  strokeCount: true,
  radical: { select: { hanzi: true, hanViet: true, strokeCount: true } },
} as const satisfies Prisma.CharacterSelect;

export type CharacterInfoRow = Prisma.CharacterGetPayload<{
  select: typeof CHARACTER_INFO_SELECT;
}>;

/** Distinct Han characters of a word, in order. */
export function hanCharacters(hanzi: string): string[] {
  return [...new Set(Array.from(hanzi).filter((char) => HAN.test(char)))];
}

/** One entry per distinct Han character of `hanzi`; a character nobody has data for keeps its place with nulls. */
export function toWordCharacters(
  hanzi: string,
  rows: readonly CharacterInfoRow[],
): DictionaryWordCharacterDto[] {
  const byHanzi = new Map(rows.map((row) => [row.hanzi, row]));
  return hanCharacters(hanzi).map((char) => {
    const row = byHanzi.get(char);
    return {
      hanzi: char,
      hanViet: row?.hanViet ?? null,
      strokeCount: row?.strokeCount ?? null,
      radical: row?.radical ?? null,
    };
  });
}

/** `:hanzi` of the character route: exactly one Han character, else 400. */
export function parseCharacterParam(raw: unknown): string {
  if (typeof raw === 'string' && HAN.test(raw)) return raw;
  const error = new ValidationError();
  error.property = 'hanzi';
  error.constraints = { isHanzi: 'isHanzi' };
  throw createSafeValidationException([error]);
}

export function characterNotFound(): NotFoundException {
  return new NotFoundException({
    code: 'CHARACTER_NOT_FOUND',
    message: 'Character not found.',
  });
}

/** Ids of the public words that are exactly `char`: words with a public Level first, then by id. */
export function characterEntriesSql(char: string): Prisma.Sql {
  return Prisma.sql`
    SELECT w."id" FROM "Word" w
    WHERE ${PUBLIC_WORD_SQL} AND w."hanzi" = ${char}
    ORDER BY ${MIN_PUBLIC_LEVEL_ORDER_SQL} ASC NULLS LAST, w."id"`;
}

/** Ids of the public HSK words that contain `char` and more: lowest Level, then shortest, then id. */
export function characterWordsSql(char: string): Prisma.Sql {
  return Prisma.sql`
    SELECT w."id"
    FROM "WordLevel" wl
    JOIN "Level" l ON l."id" = wl."levelId" AND l."status" = 'published' AND l."deletedAt" IS NULL
    JOIN "Word" w ON w."id" = wl."wordId"
    WHERE ${PUBLIC_WORD_SQL} AND w."hanzi" <> ${char} AND strpos(w."hanzi", ${char}) > 0
    GROUP BY w."id", w."hanzi"
    ORDER BY min(l."orderIndex"), char_length(w."hanzi"), w."id"
    LIMIT ${CHARACTER_WORDS_LIMIT}`;
}
