import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { normalizePinyin } from '../../common/utils/normalize-pinyin';

import { WordRevisionDto } from './dto/word-authoring.dto';

export type WordMeaningSnapshot = {
  meaningVi: string | null;
  meaningEn: string | null;
  partOfSpeech: string | null;
};

/**
 * M5.4 Word revision snapshot. `meanings` are the admin-authored rows only
 * (`WordMeaning.dataSourceId IS NULL`); `levelIds` the admin-owned WordLevel
 * rows. Source rows (CC-CEDICT, M1.2a batches, textbooks) never enter it.
 */
export type WordSnapshot = {
  hanzi: string;
  traditional: string | null;
  pinyin: string;
  pinyinTone: string | null;
  hanViet: string | null;
  levelIds: number[];
  meanings: WordMeaningSnapshot[];
};

export function wordSnapshot(input: {
  hanzi: string;
  traditional?: string | null;
  pinyin: string;
  pinyinTone?: string | null;
  hanViet?: string | null;
  levelIds: readonly number[];
  meanings: ReadonlyArray<{
    meaningVi?: string | null;
    meaningEn?: string | null;
    partOfSpeech?: string | null;
  }>;
}): WordSnapshot {
  return {
    hanzi: input.hanzi,
    traditional: input.traditional ?? null,
    pinyin: normalizePinyin(input.pinyin),
    pinyinTone: input.pinyinTone ?? null,
    hanViet: input.hanViet ?? null,
    levelIds: [...new Set(input.levelIds)].sort((a, b) => a - b),
    meanings: input.meanings.map((m) => ({
      meaningVi: m.meaningVi ?? null,
      meaningEn: m.meaningEn ?? null,
      partOfSpeech: m.partOfSpeech ?? null,
    })),
  };
}

/** Re-validates a stored snapshot with the request DTO rules. */
export function parseWordSnapshot(snapshot: Prisma.JsonValue): WordSnapshot {
  const dto = plainToInstance(WordRevisionDto, snapshot);
  const errors =
    typeof snapshot === 'object' &&
    snapshot !== null &&
    !Array.isArray(snapshot)
      ? validateSync(dto, { whitelist: true, forbidNonWhitelisted: true })
      : [true];
  if (errors.length > 0) {
    throw new ConflictException({
      code: 'CONTENT_REVISION_INVALID',
      message: 'Word revision snapshot is invalid.',
    });
  }
  return wordSnapshot(dto);
}
