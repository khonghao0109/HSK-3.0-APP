import type { Prisma, PrismaClient } from '@prisma/client';
import { isAbsolute, resolve as resolvePath, sep } from 'node:path';

import { toneMarkedPinyin } from '../content-pilot/pilot-content.validator';
import {
  type MeaningBatch,
  type MeaningBatchIssue,
  meaningBatchContentSha256,
  meaningEntryIssues,
  reviewIssues,
} from './meaning-batch';

/**
 * M1.2c (Q567): Gemini soạn nháp nghĩa tiếng Việt cho từ có cấp HSK còn thiếu.
 * Script gọi `rag-api` (ADR-010 mục 9), ghi một file lô theo định dạng M1.2a
 * (`review.status = "pending"`), không ghi DB. Người duyệt sửa, duyệt rồi nạp
 * bằng `content:import:meanings` như mọi lô; gỡ bằng `--rollback`.
 * Lô Gemini khác lô biên soạn: id `gemini-vi-YYYYMMDD-NN`, không câu ví dụ, mỗi
 * mục mang khoá `Word` (hanzi, pinyinTone) nên không cần lexicon theo cấp.
 */

export const GEMINI_DRAFT_LIMITS = {
  defaultWords: 200,
  maxWords: 500,
  wordsPerRequest: 50,
  /** Gửi tối đa chừng này ký tự nghĩa tiếng Anh mỗi từ (giới hạn của rag-api là 1.000). */
  maxMeaningEn: 500,
} as const;
/** Chờ khi rag-api báo hạn mức theo phút mà không kèm thời gian. */
const RATE_LIMIT_WAIT_MS = 60_000;
const MAX_RATE_LIMIT_WAIT_MS = 120_000;

const BATCH_ID = /^gemini-vi-(\d{8})-(\d{2})$/u;

export class MeaningDraftError extends Error {
  constructor(
    readonly code: string,
    readonly retryAfterMs?: number,
  ) {
    super(code);
    this.name = 'MeaningDraftError';
  }
}

export type DraftWord = {
  hanzi: string;
  pinyinTone: string;
  /** Cấp thấp nhất của từ. */
  level: string;
  meaningEn: string;
};
export type MeaningDraftRequestWord = {
  hanzi: string;
  pinyin: string;
  meaningEn: string;
  level: string;
};
export type MeaningDraftAnswer = {
  items: {
    index: number;
    hanzi: string;
    partOfSpeech: string;
    meaningVi: string;
  }[];
  dropped: number;
  missing: number;
  usage: { attempts: number; inputTokens: number; outputTokens: number };
};
export type MeaningDraftRequest = (
  words: MeaningDraftRequestWord[],
) => Promise<MeaningDraftAnswer>;

export function isGeminiDraftBatch(batch: Pick<MeaningBatch, 'batchId'>) {
  return BATCH_ID.test(batch.batchId ?? '');
}

/** `2026-12-22`, 1 → `gemini-vi-20261222-01`. */
export function geminiDraftBatchId(day: string, seq: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(day) || !(seq >= 1 && seq <= 99))
    throw new MeaningDraftError('BATCH_ID_INVALID');
  return `gemini-vi-${day.replace(/-/gu, '')}-${String(seq).padStart(2, '0')}`;
}

const dataSourceCode = (batchId: string) =>
  batchId.replace(BATCH_ID, 'GEMINI_VI_DRAFT_$1_$2');

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Từ có cấp HSK, `published`, chưa xoá, có nghĩa tiếng Anh, chưa có nghĩa
 * tiếng Việt nào; cấp thấp trước (`Level.orderIndex`), rồi id.
 */
export async function selectWordsWithoutVietnamese(
  db: Db,
  limit: number,
): Promise<DraftWord[]> {
  return db.$queryRaw<DraftWord[]>`
    SELECT w.hanzi, w."pinyinTone", lv.code AS level,
           string_agg(m."meaningEn", '; ' ORDER BY m."meaningOrder") AS "meaningEn"
    FROM "Word" w
    JOIN LATERAL (
      SELECT l.code, l."orderIndex"
      FROM "WordLevel" wl JOIN "Level" l ON l.id = wl."levelId"
      WHERE wl."wordId" = w.id AND l."deletedAt" IS NULL
      ORDER BY l."orderIndex" LIMIT 1
    ) lv ON true
    JOIN "WordMeaning" m ON m."wordId" = w.id AND btrim(m."meaningEn") <> ''
    WHERE w.status = 'published' AND w."deletedAt" IS NULL
      AND w."pinyinTone" IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM "WordMeaning" v
        WHERE v."wordId" = w.id AND btrim(v."meaningVi") <> ''
      )
    GROUP BY w.id, lv.code, lv."orderIndex"
    ORDER BY lv."orderIndex", w.id
    LIMIT ${limit}`;
}

function emptyBatch(batchId: string): MeaningBatch {
  const day = batchId.replace(BATCH_ID, '$1');
  return {
    schemaVersion: 1,
    batchId,
    lessons: [],
    dataSource: {
      code: dataSourceCode(batchId),
      name: `Nghĩa tiếng Việt do Gemini soạn nháp, lô ${batchId}`,
      version: '1',
      license:
        'Bản dịch máy từ nghĩa tiếng Anh của CC-CEDICT (CC BY-SA 4.0), người duyệt sửa và duyệt',
      attribution:
        'Google Gemini dịch từ CC-CEDICT; người duyệt do PO chỉ định duyệt (Q567)',
      notes: `Bản dịch máy (Gemini, soạn ngày ${day}), chưa phải nội dung biên soạn; chỉ hiện cho người học sau khi người duyệt duyệt và nạp lô.`,
    },
    review: {
      status: 'pending',
      reviewer: null,
      reviewedAt: null,
      contentSha256: null,
      notes: [],
    },
    properNames: [],
    entries: [],
  };
}

const rowsOf = (words: readonly DraftWord[]): MeaningDraftRequestWord[] =>
  words.map((word) => ({
    hanzi: word.hanzi,
    pinyin: toneMarkedPinyin(word.pinyinTone),
    meaningEn: word.meaningEn.slice(0, GEMINI_DRAFT_LIMITS.maxMeaningEn),
    level: word.level,
  }));

/**
 * Gửi từng nhóm 50 từ, giữ mục khớp đúng từ đã gửi và qua luật nghĩa của lô,
 * ghi file (`save`) sau mỗi nhóm. Hạn mức theo phút: chờ một lần rồi gửi lại
 * nhóm đó; lỗi khác hoặc lần hai: dừng, trả mã lỗi, giữ phần đã ghi.
 */
export async function draftGeminiMeaningBatch(input: {
  words: readonly DraftWord[];
  batchId: string;
  request: MeaningDraftRequest;
  save: (batch: MeaningBatch) => void;
  log: (line: string) => void;
  sleep: (ms: number) => Promise<unknown>;
}): Promise<{ batch: MeaningBatch; failure?: string }> {
  const batch = emptyBatch(input.batchId);
  const size = GEMINI_DRAFT_LIMITS.wordsPerRequest;
  const total = Math.ceil(input.words.length / size);
  const sum = { kept: 0, dropped: 0, inputTokens: 0, outputTokens: 0 };
  for (let n = 0; n < total; n += 1) {
    const words = input.words.slice(n * size, (n + 1) * size);
    const rows = rowsOf(words);
    let answer: MeaningDraftAnswer;
    try {
      answer = await input.request(rows).catch(async (error: unknown) => {
        if (
          !(error instanceof MeaningDraftError) ||
          error.code !== 'PROVIDER_RATE_LIMITED'
        )
          throw error;
        const wait = Math.min(
          error.retryAfterMs ?? RATE_LIMIT_WAIT_MS,
          MAX_RATE_LIMIT_WAIT_MS,
        );
        input.log(`request ${n + 1}/${total} rate_limited wait_ms=${wait}`);
        await input.sleep(wait);
        return input.request(rows);
      });
    } catch (error) {
      const code =
        error instanceof MeaningDraftError ? error.code : 'RAG_CALL_FAILED';
      input.log(
        `request ${n + 1}/${total} failed code=${code}; kept ${batch.entries.length} entries`,
      );
      return { batch, failure: code };
    }
    const seen = new Set<number>();
    let rejected = 0;
    for (const item of answer.items) {
      const word = words[item.index];
      const issues: string[] = [];
      meaningEntryIssues(item, '', (code) => issues.push(code));
      if (
        !word ||
        word.hanzi !== item.hanzi ||
        seen.has(item.index) ||
        issues.length > 0
      ) {
        rejected += 1;
        continue;
      }
      seen.add(item.index);
      batch.entries.push({
        hanzi: word.hanzi,
        pinyin: rows[item.index].pinyin,
        pinyinTone: word.pinyinTone,
        level: word.level,
        meaningEn: rows[item.index].meaningEn,
        partOfSpeech: item.partOfSpeech,
        meaningVi: item.meaningVi,
        examples: [],
      });
    }
    const dropped = rejected + answer.dropped + answer.missing;
    const { attempts, inputTokens, outputTokens } = answer.usage;
    sum.kept += seen.size;
    sum.dropped += dropped;
    sum.inputTokens += inputTokens;
    sum.outputTokens += outputTokens;
    input.log(
      `request ${n + 1}/${total} words=${words.length} kept=${seen.size} dropped=${dropped} attempts=${attempts} inputTokens=${inputTokens} outputTokens=${outputTokens}`,
    );
    input.save(batch);
  }
  input.log(
    `total words=${input.words.length} kept=${sum.kept} dropped=${sum.dropped} inputTokens=${sum.inputTokens} outputTokens=${sum.outputTokens}`,
  );
  return { batch };
}

/** Luật của lô Gemini: đầu lô như M1.2a, mục có khoá `Word`, không câu ví dụ. */
export function validateGeminiDraftBatch(
  batch: MeaningBatch,
): MeaningBatchIssue[] {
  const issues: MeaningBatchIssue[] = [];
  const add = (code: string, path: string, message: string) =>
    issues.push({ code, path, message });
  if (batch.schemaVersion !== 1)
    add('schema_invalid', 'schemaVersion', 'phải là 1');
  if (!isGeminiDraftBatch(batch))
    add('batch_id_invalid', 'batchId', '= gemini-vi-YYYYMMDD-NN');
  else if (batch.dataSource?.code !== dataSourceCode(batch.batchId))
    add(
      'data_source_code_invalid',
      'dataSource.code',
      `phải là ${dataSourceCode(batch.batchId)}`,
    );
  for (const key of [
    'name',
    'version',
    'license',
    'attribution',
    'notes',
  ] as const) {
    if (!batch.dataSource?.[key]?.trim())
      add('data_source_field_missing', `dataSource.${key}`, 'bắt buộc');
  }
  reviewIssues(batch, add);
  if ((batch.properNames ?? []).length > 0)
    add('proper_names_not_allowed', 'properNames', 'lô Gemini không có');
  const seen = new Set<string>();
  for (const [index, entry] of (batch.entries ?? []).entries()) {
    const at = `entries[${index}]`;
    if (!entry.hanzi?.trim() || !entry.pinyinTone?.trim()) {
      add('word_key_missing', at, 'cần hanzi và pinyinTone của Word');
    }
    const key = `${entry.hanzi}\u0000${entry.pinyinTone}`;
    if (seen.has(key)) add('word_duplicate', at, `${entry.hanzi} lặp trong lô`);
    seen.add(key);
    meaningEntryIssues(entry, at, add);
    for (const e of (entry.examples ?? []).keys())
      add(
        'example_not_allowed',
        `${at}.examples[${e}]`,
        'lô Gemini không có câu ví dụ',
      );
  }
  return issues;
}

/**
 * Từ của lô Gemini theo khoá (hanzi, pinyinTone): đúng một `Word` published, và
 * chưa có nghĩa tiếng Việt của nguồn khác (hai lô soạn trước khi nạp, hoặc lô
 * biên soạn nạp xen giữa, sẽ cho một từ hai nghĩa Việt). Sai thì báo lỗi, không tự tạo.
 */
export async function resolveGeminiDraftWords(
  db: Db,
  batch: MeaningBatch,
): Promise<{ wordId: number; entryIndex: number }[]> {
  const resolved: { wordId: number; entryIndex: number }[] = [];
  for (const [entryIndex, entry] of batch.entries.entries()) {
    const words = await db.word.findMany({
      where: {
        hanzi: entry.hanzi,
        pinyinTone: entry.pinyinTone,
        status: 'published',
        deletedAt: null,
      },
      select: {
        id: true,
        meanings: {
          where: {
            meaningVi: { not: null },
            NOT: { dataSource: { code: batch.dataSource.code } },
          },
          select: { meaningVi: true },
        },
      },
      take: 2,
    });
    const key = `(${entry.hanzi}, ${entry.pinyinTone})`;
    if (words.length !== 1)
      throw new MeaningDraftError(
        `${words.length === 0 ? 'Không có' : 'Nhiều hơn một'} Word published ${key}; không tự tạo Word`,
      );
    if (words[0].meanings.some((m) => m.meaningVi?.trim()))
      throw new MeaningDraftError(
        `${key} đã có nghĩa tiếng Việt của nguồn khác; bỏ mục này khỏi lô rồi duyệt lại`,
      );
    resolved.push({ wordId: words[0].id, entryIndex });
  }
  return resolved;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const count = (value: unknown) =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

/** Lời gọi `POST /internal/v1/word-meanings/draft` của rag-api, như phụ đề nháp (M3.8d). */
export function requestRagMeaningDraft(
  ragUrl: string,
  secret: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 150_000,
): MeaningDraftRequest {
  return async (words) => {
    const response = await fetchImpl(
      new URL('/internal/v1/word-meanings/draft', ragUrl),
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-internal-secret': secret,
        },
        body: JSON.stringify({ words }),
        signal: AbortSignal.timeout(timeoutMs),
        // A redirect would send the secret somewhere else.
        redirect: 'error',
      },
    );
    const body: unknown = await response.json().catch(() => null);
    if (response.status !== 200) {
      const error = isRecord(body) && isRecord(body.error) ? body.error : {};
      throw new MeaningDraftError(
        typeof error.code === 'string'
          ? error.code
          : `RAG_HTTP_${response.status}`,
        typeof error.retryAfterMs === 'number' ? error.retryAfterMs : undefined,
      );
    }
    const usage = isRecord(body) && isRecord(body.usage) ? body.usage : {};
    if (
      !isRecord(body) ||
      !Array.isArray(body.items) ||
      !count(body.dropped) ||
      !count(body.missing) ||
      !count(usage.attempts) ||
      !count(usage.inputTokens) ||
      !count(usage.outputTokens) ||
      !(body.items as unknown[]).every(
        (item) =>
          isRecord(item) &&
          count(item.index) &&
          typeof item.hanzi === 'string' &&
          typeof item.partOfSpeech === 'string' &&
          typeof item.meaningVi === 'string',
      )
    )
      throw new MeaningDraftError('RAG_ANSWER_INVALID');
    return body as MeaningDraftAnswer;
  };
}

export type MeaningDraftCommandDeps = {
  db: Db;
  /** Gọi khi cần gửi đi; `--dry-run` và `--check` không gọi. */
  makeRequest: () => MeaningDraftRequest;
  readFile: (path: string) => string;
  writeFile: (path: string, text: string) => void;
  fileExists: (path: string) => boolean;
  log: (line: string) => void;
  sleep: (ms: number) => Promise<unknown>;
  /** `YYYY-MM-DD`. */
  today: string;
  /** Gốc repo: `--out` phải nằm ngoài. */
  repoRoot: string;
};

/**
 * `content:draft:meanings`:
 *   --dry-run [--limit N]           in danh sách từ sẽ gửi, không gọi mạng, không ghi file
 *   --out <file> [--limit N] [--seq NN]  soạn lô, ghi file ngoài repo (không ghi đè)
 *   --check <file>                  in lỗi và contentSha256 của file lô (để duyệt)
 * Trả mã thoát: 0 xong, 1 lỗi tham số/lô, 75 dừng giữa chừng (file giữ phần đã xong).
 */
export async function runMeaningDraftCommand(
  argv: readonly string[],
  deps: MeaningDraftCommandDeps,
): Promise<number> {
  const value = (flag: string) => {
    const index = argv.indexOf(flag);
    return index === -1 ? undefined : argv[index + 1];
  };
  const check = value('--check');
  if (check !== undefined) {
    const batch = JSON.parse(deps.readFile(check)) as MeaningBatch;
    const issues = validateGeminiDraftBatch(batch);
    for (const i of issues) deps.log(`${i.code} ${i.path} ${i.message}`);
    deps.log(
      `entries=${batch.entries?.length ?? 0} issues=${issues.length} contentSha256=${meaningBatchContentSha256(batch)}`,
    );
    return issues.length === 0 ? 0 : 1;
  }
  const limit = Number(value('--limit') ?? GEMINI_DRAFT_LIMITS.defaultWords);
  const seq = Number(value('--seq') ?? 1);
  const dryRun = argv.includes('--dry-run');
  const out = value('--out');
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > GEMINI_DRAFT_LIMITS.maxWords
  ) {
    deps.log(`--limit phải từ 1 tới ${GEMINI_DRAFT_LIMITS.maxWords}`);
    return 1;
  }
  const batchId = geminiDraftBatchId(deps.today, seq);
  if (!dryRun) {
    if (!out || !isAbsolute(out)) {
      deps.log('Cần --out <đường dẫn tuyệt đối> (hoặc --dry-run)');
      return 1;
    }
    const target = resolvePath(out);
    if (`${target}${sep}`.startsWith(`${resolvePath(deps.repoRoot)}${sep}`)) {
      deps.log('--out phải nằm ngoài repo: lô Gemini chưa duyệt không vào git');
      return 1;
    }
    if (deps.fileExists(target)) {
      deps.log(`${target} đã có; không ghi đè lô có thể đang duyệt`);
      return 1;
    }
  }
  const words = await selectWordsWithoutVietnamese(deps.db, limit);
  if (dryRun) {
    for (const w of words)
      deps.log(`${w.level}\t${w.hanzi}\t${w.pinyinTone}\t${w.meaningEn}`);
    deps.log(
      `dry-run batch=${batchId} words=${words.length} requests=${Math.ceil(words.length / GEMINI_DRAFT_LIMITS.wordsPerRequest)}`,
    );
    return 0;
  }
  if (words.length === 0) {
    deps.log('Không còn từ nào cần soạn');
    return 0;
  }
  const target = resolvePath(out as string);
  const { failure } = await draftGeminiMeaningBatch({
    words,
    batchId,
    request: deps.makeRequest(),
    save: (batch) =>
      deps.writeFile(target, `${JSON.stringify(batch, null, 2)}\n`),
    log: deps.log,
    sleep: deps.sleep,
  });
  return failure ? 75 : 0;
}
