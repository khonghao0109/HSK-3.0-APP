import type { PrismaClient } from '@prisma/client';

import { normalizePinyin } from '../../common/utils/normalize-pinyin';
import {
  TEXTBOOK_DATA_SOURCE,
  type TextbookWord,
} from './textbook-seeddata.converter';
import { textbookPinyinTone } from './textbook-pinyin-tone';

/**
 * M2.13b FIX-3 (PO 24/11/2026) published draft textbook "Danh từ riêng" Words;
 * PO 30/11/2026 extends it to every textbook-only draft Word (see
 * `decideTextbookWordPublish`). One row lock + one AuditLog per Word.
 */
export const PROPER_NOUN_POS = 'Danh từ riêng';
export const PROPER_NOUN_AUDIT_ACTION = 'word.auto_published_proper_noun';

export const TEXTBOOK_WORD_AUDIT_ACTION = 'word.auto_published_textbook_word';

export interface TextbookWordPublishCandidate {
  readonly publish: boolean;
  readonly status: string;
  readonly deletedAt: Date | null;
  /** Codes of every WordSource of the Word. */
  readonly sourceCodes: readonly string[];
  /** Derived from the textbook pinyin (`textbookPinyinTone`). */
  readonly pinyinTone: string | null;
  readonly meaningVi: string | null;
  /** Another Word already has this hanzi, pinyin and pinyinTone (unique key). */
  readonly pinyinToneTaken: boolean;
}

export type TextbookWordPublishDecision =
  | 'publish'
  | 'dry_run'
  | 'not_textbook_draft'
  | 'no_pinyin_tone'
  | 'no_meaning'
  | 'pinyin_tone_conflict';

function isTextbookOnlyDraft(
  word: Pick<
    TextbookWordPublishCandidate,
    'status' | 'deletedAt' | 'sourceCodes'
  >,
): boolean {
  return (
    word.status === 'draft' &&
    word.deletedAt === null &&
    word.sourceCodes.length > 0 &&
    // A dictionary Word, even one the textbook also cites, is never touched.
    word.sourceCodes.every((code) => code === TEXTBOOK_DATA_SOURCE.code)
  );
}

/**
 * PO 30/11/2026: under `--publish`, a draft Word that only the textbook
 * importer created is published when it meets the published-Word conditions
 * (a pinyinTone derived from the textbook pinyin and a Vietnamese meaning).
 */
export function decideTextbookWordPublish(
  candidate: TextbookWordPublishCandidate,
): TextbookWordPublishDecision {
  if (!candidate.publish) return 'dry_run';
  if (!isTextbookOnlyDraft(candidate)) return 'not_textbook_draft';
  if (candidate.pinyinTone === null) return 'no_pinyin_tone';
  if ((candidate.meaningVi ?? '').trim() === '') return 'no_meaning';
  if (candidate.pinyinToneTaken) return 'pinyin_tone_conflict';
  return 'publish';
}

const wordKey = (hanzi: string, pinyin: string): string =>
  `${hanzi}\u0000${normalizePinyin(pinyin)}`;

function properNounPos(
  words: readonly TextbookWord[],
): Map<string, string | null> {
  return new Map(
    words
      .filter((word) => word.partOfSpeech?.trim() === PROPER_NOUN_POS)
      .map((word) => [wordKey(word.hanzi, word.pinyin), word.partOfSpeech]),
  );
}

/**
 * Dry-run report: proper nouns of the file a `--publish` run would approve.
 * Mirrors `resolveTextbookWords`: a hanzi with no row becomes a new textbook
 * draft; otherwise only an existing draft textbook-only Word counts (a
 * dictionary Word never does). Reads only.
 */
export async function countProperNounCandidates(
  prisma: PrismaClient,
  words: readonly TextbookWord[],
): Promise<number> {
  let count = 0;
  for (const [key, partOfSpeech] of properNounPos(words)) {
    const [hanzi] = key.split('\u0000');
    const rows = await prisma.word.findMany({
      where: { hanzi },
      select: {
        status: true,
        deletedAt: true,
        sources: { select: { dataSource: { select: { code: true } } } },
      },
    });
    if (
      rows.length === 0 ||
      rows.some(
        (row) =>
          partOfSpeech?.trim() === PROPER_NOUN_POS &&
          isTextbookOnlyDraft({
            status: row.status,
            deletedAt: row.deletedAt,
            sourceCodes: row.sources.map((source) => source.dataSource.code),
          }),
      )
    ) {
      count += 1;
    }
  }
  return count;
}

export interface TextbookWordPublishResult {
  readonly properNouns: number;
  readonly textbookWords: number;
  /** Textbook-only drafts left draft, with the reason (never auto-approved). */
  readonly keptDraft: ReadonlyArray<{
    hanzi: string;
    pinyin: string;
    reason: Exclude<TextbookWordPublishDecision, 'publish' | 'dry_run'>;
  }>;
}

/**
 * Publishes the lesson's draft textbook-only Words, one transaction per Word:
 * `SELECT … FOR UPDATE`, re-check, update (status + pinyinTone), audit.
 */
export async function autoPublishTextbookWords(
  prisma: PrismaClient,
  input: {
    readonly lessonId: number;
    readonly words: readonly TextbookWord[];
    readonly actorId: number;
    readonly publish: boolean;
  },
): Promise<TextbookWordPublishResult> {
  const result = {
    properNouns: 0,
    textbookWords: 0,
    keptDraft: [] as Array<TextbookWordPublishResult['keptDraft'][number]>,
  };
  if (!input.publish) return result;
  const byKey = new Map(
    input.words.map((word) => [wordKey(word.hanzi, word.pinyin), word]),
  );
  const lessonWords = await prisma.lessonWord.findMany({
    where: { lessonId: input.lessonId, word: { status: 'draft' } },
    orderBy: { wordId: 'asc' },
    select: { word: { select: { id: true, hanzi: true, pinyin: true } } },
  });
  for (const { word } of lessonWords) {
    const source = byKey.get(wordKey(word.hanzi, word.pinyin));
    if (source === undefined) continue;
    const pinyinTone = textbookPinyinTone(source.pinyin, source.hanzi);
    const proper = source.partOfSpeech?.trim() === PROPER_NOUN_POS;
    const decision = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{ status: string; deletedAt: Date | null }>
      >`SELECT "status"::text AS "status", "deletedAt" FROM "Word" WHERE "id" = ${word.id} FOR UPDATE`;
      const sources = await tx.wordSource.findMany({
        where: { wordId: word.id },
        select: { dataSource: { select: { code: true } } },
      });
      const row = locked[0];
      if (row === undefined) return 'not_textbook_draft' as const;
      // `@@unique([hanzi, pinyin, pinyinTone])`: never let one Word abort the lesson.
      const taken =
        pinyinTone !== null &&
        (await tx.word.count({
          where: {
            hanzi: word.hanzi,
            pinyin: word.pinyin,
            pinyinTone,
            id: { not: word.id },
          },
        })) > 0;
      const verdict = decideTextbookWordPublish({
        publish: input.publish,
        status: row.status,
        deletedAt: row.deletedAt,
        sourceCodes: sources.map((s) => s.dataSource.code),
        pinyinTone,
        meaningVi: source.meaningVi,
        pinyinToneTaken: taken,
      });
      if (verdict !== 'publish') return verdict;
      await tx.word.update({
        where: { id: word.id },
        data: {
          status: 'published',
          pinyinTone,
          publishedAt: new Date(),
          publishedById: input.actorId,
          updatedById: input.actorId,
        },
        select: { id: true },
      });
      // Ids and codes only: no hanzi, meaning or user data.
      await tx.auditLog.create({
        data: {
          actorId: input.actorId,
          action: proper
            ? PROPER_NOUN_AUDIT_ACTION
            : TEXTBOOK_WORD_AUDIT_ACTION,
          targetType: 'word',
          targetId: String(word.id),
          beforeSummary: { status: 'draft' },
          afterSummary: {
            wordId: word.id,
            status: 'published',
            dataSource: TEXTBOOK_DATA_SOURCE.code,
          },
        },
        select: { id: true },
      });
      return verdict;
    });
    if (decision === 'publish') {
      if (proper) result.properNouns += 1;
      else result.textbookWords += 1;
    } else if (decision !== 'dry_run' && decision !== 'not_textbook_draft') {
      result.keptDraft.push({
        hanzi: source.hanzi,
        pinyin: source.pinyin,
        reason: decision,
      });
    }
  }
  return result;
}
