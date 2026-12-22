import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { canonicalJson } from '../../common/utils/canonical-json';
import { toneMarkedPinyin } from '../content-pilot/pilot-content.validator';

/**
 * M1.2a/M1.2b (PO 17/11/2026, P1–P2; HSK2–HSK3: Q493, Q494): lô nghĩa tiếng Việt + câu ví dụ.
 *
 * Một file `backend/content/hsk<cấp>/meanings/batch-NN.json` là một lô; trạng thái
 * duyệt nằm trong `review` của file (P1, không migration). Người duyệt điền
 * `reviewer`, `reviewedAt` và `contentSha256` (= `meaningBatchContentSha256`)
 * khi duyệt, nên bản duyệt gắn chặt với nội dung. Module thuần, chỉ đọc file
 * đã commit trong repo.
 */

export const MEANING_BATCH_LIMITS = {
  maxMeaningLength: 200,
  maxTranslationLength: 300,
  maxExamples: 3,
} as const;

export const MEANING_LEVELS = ['HSK1', 'HSK2', 'HSK3'] as const;
export type MeaningLevel = (typeof MEANING_LEVELS)[number];
/** Số chữ Hán tối đa của một câu ví dụ theo cấp. */
export const MAX_EXAMPLE_HAN: Record<MeaningLevel, number> = {
  HSK1: 12,
  HSK2: 16,
  HSK3: 20,
};

export const PARTS_OF_SPEECH = [
  'danh từ',
  'danh từ riêng',
  'động từ',
  'tính từ',
  'phó từ',
  'đại từ',
  'số từ',
  'lượng từ',
  'giới từ',
  'liên từ',
  'trợ từ',
  'thán từ',
  'cụm từ',
  'tiền tố',
  'hậu tố',
] as const;

export type MeaningBatchExample = {
  hanzi: string;
  pinyin: string;
  translationVi: string;
};
export type MeaningBatchEntry = {
  hanzi: string;
  pinyin: string;
  partOfSpeech: string;
  meaningVi: string;
  examples: MeaningBatchExample[];
  /** Chỉ lô Gemini (M1.2c): khoá `Word` (hanzi, pinyinTone), cấp và nghĩa tiếng Anh để người duyệt đối chiếu. */
  pinyinTone?: string;
  level?: string;
  meaningEn?: string;
};
export type MeaningBatch = {
  schemaVersion: 1;
  /** `hsk<cấp>-vi-NN`. */
  batchId: string;
  /** Bài của khoá chủ đề dùng lô này; rỗng khi lô chưa gắn với bài nào (HSK2–HSK3). */
  lessons: number[];
  dataSource: {
    code: string;
    name: string;
    version: string;
    license: string;
    attribution: string;
    notes: string;
  };
  review: {
    /** `pending`, `changes_requested` hoặc `approved`; để `string` để không đổi thứ tự enum Swagger (xem PinSwaggerEnumOrder). */
    status: string;
    reviewer: string | null;
    reviewedAt: string | null;
    contentSha256: string | null;
    notes: string[];
  };
  properNames: { hanzi: string; pinyin: string; note: string }[];
  entries: MeaningBatchEntry[];
};

export type MeaningBatchIssue = { code: string; path: string; message: string };

export type MeaningLexicon = {
  level: MeaningLevel;
  /** hanzi → các cách đọc của đúng cấp (pinyin bỏ dấu như `Word.pinyin`, pinyin có dấu). */
  readings: Map<string, { pinyin: string; marked: string; tone: string }[]>;
  /** Từ được dùng trong câu ví dụ: cấp này và các cấp thấp hơn. */
  vocabulary: Set<string>;
  /** Mọi âm tiết pinyin bỏ dấu có trong `final_words.json` (để đếm âm tiết). */
  syllables: Set<string>;
};

/** Cấp của lô theo `batchId`; `null` khi id sai dạng. */
export function batchLevel(batch: MeaningBatch): MeaningLevel | null {
  const match = /^hsk([123])-vi-\d{2}$/u.exec(batch.batchId ?? '');
  return match ? (`HSK${match[1]}` as MeaningLevel) : null;
}

/** `HSK30_VI_HSK2_B01` → `hsk2-vi-01`; mã khác dạng giữ nguyên. */
export function batchIdOfDataSource(code: string): string {
  const match = /^HSK30_VI_HSK([123])_B(\d{2})$/u.exec(code);
  return match ? `hsk${match[1]}-vi-${match[2]}` : code;
}

export type LexiconRow = {
  hanzi: string;
  pinyin: string;
  pinyin_tone?: string | null;
  level: string | null;
};
const finalWordsCache = new Map<string, LexiconRow[]>();

export function loadMeaningLexicon(
  backendRoot: string,
  level: MeaningLevel,
): MeaningLexicon {
  const path = join(backendRoot, 'scripts/dictionary/parsed/final_words.json');
  const rows =
    finalWordsCache.get(path) ??
    (JSON.parse(readFileSync(path, 'utf8')) as LexiconRow[]);
  finalWordsCache.set(path, rows);
  return buildMeaningLexicon(rows, level);
}

/** Lexicon từ các dòng dạng `final_words.json` (file cho CLI, DB cho admin). */
export function buildMeaningLexicon(
  rows: readonly LexiconRow[],
  level: MeaningLevel,
): MeaningLexicon {
  const allowed = new Set<string | null>(
    MEANING_LEVELS.slice(0, MEANING_LEVELS.indexOf(level) + 1),
  );
  const readings: MeaningLexicon['readings'] = new Map();
  const vocabulary = new Set<string>();
  const syllables = new Set<string>();
  for (const row of rows) {
    // Chỉ âm tiết Hán có số thanh: loại chữ Latin trong mục CC-CEDICT (`T恤` → `T`).
    for (const syllable of (row.pinyin_tone ?? '')
      .toLowerCase()
      .split(/\s+/u)) {
      const match = /^([a-z:]+)[1-5]$/u.exec(syllable);
      if (match) syllables.add(match[1].replace(/u:/gu, 'v'));
    }
    if (!allowed.has(row.level) || !row.pinyin_tone) continue;
    vocabulary.add(row.hanzi);
    if (row.level !== level) continue;
    const bucket = readings.get(row.hanzi) ?? [];
    bucket.push({
      pinyin: row.pinyin,
      marked: toneMarkedPinyin(row.pinyin_tone),
      tone: row.pinyin_tone,
    });
    readings.set(row.hanzi, bucket);
  }
  return { level, readings, vocabulary, syllables };
}

/** Hash nội dung được duyệt (không gồm `review`). */
export function meaningBatchContentSha256(batch: MeaningBatch): string {
  const { batchId, lessons, dataSource, properNames, entries } = batch;
  return createHash('sha256')
    .update(
      canonicalJson({ batchId, lessons, dataSource, properNames, entries }),
    )
    .digest('hex');
}

/**
 * PO 17/11/2026 (PR #10): câu ví dụ của lô được `published` khi và chỉ khi lô
 * `approved` có người duyệt, ngày duyệt hợp lệ và `contentSha256` khớp nội dung;
 * mọi trường hợp khác là `draft`.
 */
export function exampleStatusFor(batch: MeaningBatch): 'published' | 'draft' {
  const review = batch.review;
  return review?.status === 'approved' &&
    Boolean(review.reviewer?.trim()) &&
    /^\d{4}-\d{2}-\d{2}$/u.test(review.reviewedAt ?? '') &&
    review.contentSha256 === meaningBatchContentSha256(batch)
    ? 'published'
    : 'draft';
}

const HAN = /\p{Script=Han}/u;
const PUNCT = /[\s\p{P}]/u;

/** So pinyin có dấu: NFC, chữ thường, bỏ khoảng trắng và dấu nháy. */
export function comparablePinyin(value: string): string {
  return value
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\s'’-]/gu, '');
}

/** Chữ Hán của câu, bỏ dấu câu và khoảng trắng; `null` khi có ký tự lạ (chữ số, Latin…). */
export function hanOnly(sentence: string): string | null {
  let out = '';
  for (const char of sentence) {
    if (HAN.test(char)) out += char;
    else if (!PUNCT.test(char)) return null;
  }
  return out;
}

/** Tách câu thành các từ trong `vocabulary` (quy hoạch động, ưu tiên từ dài). */
export function segmentWords(
  han: string,
  vocabulary: ReadonlySet<string>,
): string[] | null {
  const chars = [...han];
  const best = Array.from(
    { length: chars.length + 1 },
    (): string[] | null => null,
  );
  best[0] = [];
  const at = (start: number, end: number) => chars.slice(start, end).join('');
  for (let end = 1; end <= chars.length; end += 1) {
    for (let start = 0; start < end; start += 1) {
      const prefix = best[start];
      const word = at(start, end);
      if (prefix === null || !vocabulary.has(word)) continue;
      const candidate = [...prefix, word];
      if (
        best[end] === null ||
        candidate.length < (best[end] as string[]).length
      ) {
        best[end] = candidate;
      }
    }
  }
  return best[chars.length];
}

/** Các số âm tiết có thể có của câu pinyin (mỗi cụm chữ cái tách theo bảng âm tiết). */
export function syllableCounts(
  pinyin: string,
  syllables: ReadonlySet<string>,
): Set<number> {
  const letters = pinyin
    .normalize('NFD')
    .replace(/[\u0300-\u0307\u0309-\u036f]/gu, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/ü/gu, 'v');
  let totals = new Set<number>([0]);
  for (const chunk of letters.split(/[^a-z]+/u).filter(Boolean)) {
    const counts: Set<number>[] = Array.from(
      { length: chunk.length + 1 },
      () => new Set(),
    );
    counts[0].add(0);
    for (let end = 1; end <= chunk.length; end += 1) {
      for (let start = Math.max(0, end - 6); start < end; start += 1) {
        if (!syllables.has(chunk.slice(start, end))) continue;
        for (const n of counts[start]) counts[end].add(n + 1);
      }
    }
    const next = new Set<number>();
    for (const a of totals)
      for (const b of counts[chunk.length]) next.add(a + b);
    totals = next;
  }
  return totals;
}

type AddIssue = (code: string, path: string, message: string) => void;

/** Luật `review` của lô (M1.2a); dùng chung cho lô Gemini (M1.2c). */
export function reviewIssues(batch: MeaningBatch, add: AddIssue): void {
  const review = batch.review;
  if (
    !review ||
    !['approved', 'changes_requested', 'pending'].includes(review.status)
  ) {
    add(
      'review_invalid',
      'review.status',
      'approved | changes_requested | pending',
    );
  } else if (review.status === 'approved') {
    if (!review.reviewer?.trim())
      add(
        'review_reviewer_missing',
        'review.reviewer',
        'lô approved phải có người duyệt',
      );
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(review.reviewedAt ?? '')) {
      add('review_date_missing', 'review.reviewedAt', 'YYYY-MM-DD');
    }
    if (review.contentSha256 !== meaningBatchContentSha256(batch)) {
      add(
        'review_hash_mismatch',
        'review.contentSha256',
        'nội dung đã đổi sau khi duyệt hoặc hash sai',
      );
    }
  }
}

/** Luật từ loại và nghĩa của một mục (M1.2a); dùng chung cho lô Gemini (M1.2c). */
export function meaningEntryIssues(
  entry: Pick<MeaningBatchEntry, 'partOfSpeech' | 'meaningVi'>,
  at: string,
  add: AddIssue,
): void {
  // Từ đa từ loại ghi "danh từ, động từ" (PO 17/11/2026).
  const parts = (entry.partOfSpeech ?? '').split(', ');
  if (
    new Set(parts).size !== parts.length ||
    !parts.every((part) =>
      (PARTS_OF_SPEECH as readonly string[]).includes(part),
    )
  ) {
    add('part_of_speech_invalid', `${at}.partOfSpeech`, entry.partOfSpeech);
  }
  const meaning = entry.meaningVi ?? '';
  if (!meaning.trim() || meaning !== meaning.trim())
    add('meaning_blank', `${at}.meaningVi`, 'rỗng hoặc thừa khoảng trắng');
  if (meaning.length > MEANING_BATCH_LIMITS.maxMeaningLength)
    add(
      'meaning_too_long',
      `${at}.meaningVi`,
      `> ${MEANING_BATCH_LIMITS.maxMeaningLength}`,
    );
  if (/[.。]$/u.test(meaning))
    add('meaning_trailing_period', `${at}.meaningVi`, 'không dấu chấm cuối');
  if (/^\p{Lu}/u.test(meaning) && entry.partOfSpeech !== 'danh từ riêng')
    add('meaning_capitalized', `${at}.meaningVi`, 'không viết hoa đầu');
  if (entry.partOfSpeech === 'lượng từ' && !meaning.startsWith('(lượng từ)')) {
    add(
      'measure_word_label',
      `${at}.meaningVi`,
      'lượng từ phải bắt đầu bằng "(lượng từ)"',
    );
  }
}

export function validateMeaningBatch(
  batch: MeaningBatch,
  lexicon: MeaningLexicon,
  seenExamples: ReadonlySet<string> = new Set(),
): MeaningBatchIssue[] {
  const issues: MeaningBatchIssue[] = [];
  const add = (code: string, path: string, message: string) =>
    issues.push({ code, path, message });
  const level = batchLevel(batch);
  const number = (batch.batchId ?? '').slice(-2);
  if (level && level !== lexicon.level) {
    // Mọi lỗi khác (từ ngoài cấp…) chỉ là hệ quả của việc này.
    add(
      'batch_level_mismatch',
      'batchId',
      `lô ${batch.batchId} là ${level}, cần ${lexicon.level}`,
    );
    return issues;
  }
  if (batch.schemaVersion !== 1)
    add('schema_invalid', 'schemaVersion', 'phải là 1');
  if (!level) add('batch_id_invalid', 'batchId', '= hsk<1–3>-vi-NN');
  else if (batch.dataSource?.code !== `HSK30_VI_${level}_B${number}`) {
    add(
      'data_source_code_invalid',
      'dataSource.code',
      `phải là HSK30_VI_${level}_B${number}`,
    );
  }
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

  const vocabulary = new Set(lexicon.vocabulary);
  for (const [index, name] of (batch.properNames ?? []).entries()) {
    const han = hanOnly(name.hanzi);
    if (!han || !segmentWords(han, vocabulary)) {
      add(
        'proper_name_above_level',
        `properNames[${index}]`,
        `${name.hanzi} phải ghép từ từ ≤ ${lexicon.level}`,
      );
    }
    if (!name.note?.trim())
      add(
        'proper_name_note_missing',
        `properNames[${index}].note`,
        'ghi rõ là tên riêng',
      );
    vocabulary.add(name.hanzi);
  }

  const seenWords = new Set<string>();
  const seen = new Set(seenExamples);
  for (const [index, entry] of (batch.entries ?? []).entries()) {
    const at = `entries[${index}]`;
    const reading = lexicon.readings
      .get(entry.hanzi)
      ?.find(
        (r) => comparablePinyin(r.marked) === comparablePinyin(entry.pinyin),
      );
    if (!reading) {
      add(
        'word_not_found',
        at,
        `(${entry.hanzi}, ${entry.pinyin}) không phải cách đọc ${lexicon.level} trong Word`,
      );
    }
    const key = `${entry.hanzi}\u0000${comparablePinyin(entry.pinyin)}`;
    if (seenWords.has(key))
      add('word_duplicate', at, `${entry.hanzi} lặp trong lô`);
    seenWords.add(key);

    meaningEntryIssues(entry, at, add);

    const examples = entry.examples ?? [];
    if (
      examples.length < 1 ||
      examples.length > MEANING_BATCH_LIMITS.maxExamples
    ) {
      add(
        'example_count',
        `${at}.examples`,
        `cần 1–${MEANING_BATCH_LIMITS.maxExamples} câu`,
      );
    }
    for (const [e, example] of examples.entries()) {
      const ep = `${at}.examples[${e}]`;
      const han = hanOnly(example.hanzi ?? '');
      if (!han) {
        add('example_invalid_chars', `${ep}.hanzi`, 'chỉ chữ Hán và dấu câu');
        continue;
      }
      if ([...han].length > MAX_EXAMPLE_HAN[lexicon.level]) {
        add(
          'example_too_long',
          `${ep}.hanzi`,
          `> ${MAX_EXAMPLE_HAN[lexicon.level]} chữ Hán`,
        );
      }
      if (!example.hanzi.includes(entry.hanzi))
        add('example_missing_word', `${ep}.hanzi`, `không chứa ${entry.hanzi}`);
      if (!segmentWords(han, vocabulary))
        add(
          'example_above_level',
          `${ep}.hanzi`,
          `${example.hanzi} có từ vượt ${lexicon.level}`,
        );
      if (
        !syllableCounts(example.pinyin ?? '', lexicon.syllables).has(
          [...han].length,
        )
      ) {
        add(
          'example_pinyin_count',
          `${ep}.pinyin`,
          `số âm tiết không khớp ${[...han].length} chữ Hán`,
        );
      }
      if (!/[\u0300-\u036f]/u.test((example.pinyin ?? '').normalize('NFD'))) {
        add('example_pinyin_no_tone', `${ep}.pinyin`, 'thiếu dấu thanh');
      }
      const vi = example.translationVi ?? '';
      if (!vi.trim() || vi.length > MEANING_BATCH_LIMITS.maxTranslationLength) {
        add(
          'example_translation_invalid',
          `${ep}.translationVi`,
          'rỗng hoặc quá dài',
        );
      }
      if (seen.has(han))
        add(
          'example_duplicate',
          `${ep}.hanzi`,
          `${example.hanzi} trùng câu khác`,
        );
      seen.add(han);
    }
  }
  return issues;
}

/** Câu ví dụ (chỉ chữ Hán) của một lô, để kiểm trùng giữa các lô. */
export function batchExampleKeys(batch: MeaningBatch): string[] {
  return batch.entries.flatMap((entry) =>
    entry.examples.map((example) => hanOnly(example.hanzi) ?? example.hanzi),
  );
}

export type MeaningBatchReport = {
  batches: {
    level: MeaningLevel;
    file: string;
    batch: MeaningBatch;
    issues: MeaningBatchIssue[];
  }[];
  issues: string[];
  /** Lô chưa `approved`. */
  pending: string[];
  coverage: Record<
    MeaningLevel,
    { words: number; covered: number; missing: string[]; repeated: string[] }
  >;
};

/** Kiểm mọi lô đã có của HSK1–HSK3: từng lô, câu ví dụ trùng giữa các lô, độ phủ từng cấp. */
export function checkMeaningBatches(backendRoot: string): MeaningBatchReport {
  const none = { words: 0, covered: 0, missing: [], repeated: [] };
  const report: MeaningBatchReport = {
    batches: [],
    issues: [],
    pending: [],
    coverage: { HSK1: none, HSK2: none, HSK3: none },
  };
  const seen = new Set<string>();
  for (const level of MEANING_LEVELS) {
    const lexicon = loadMeaningLexicon(backendRoot, level);
    const key = (hanzi: string, pinyin: string) =>
      `${hanzi} ${comparablePinyin(pinyin)}`;
    const wanted = new Set(
      [...lexicon.readings].flatMap(([hanzi, readings]) =>
        readings.map((reading) => key(hanzi, reading.marked)),
      ),
    );
    const covered = new Set<string>();
    const repeated: string[] = [];
    const dir = join(backendRoot, `content/${level.toLowerCase()}/meanings`);
    const files = existsSync(dir)
      ? readdirSync(dir).filter((f) => /^batch-\d{2}\.json$/u.test(f))
      : [];
    for (const file of files.sort()) {
      const batch = JSON.parse(
        readFileSync(join(dir, file), 'utf8'),
      ) as MeaningBatch;
      const issues = validateMeaningBatch(batch, lexicon, seen);
      for (const example of batchExampleKeys(batch)) seen.add(example);
      for (const entry of batch.entries) {
        const word = key(entry.hanzi, entry.pinyin);
        if (covered.has(word)) repeated.push(word);
        covered.add(word);
      }
      const name = `${level}/${file}`;
      if (batch.review?.status !== 'approved') report.pending.push(name);
      report.issues.push(
        ...issues.map((i) => `${name} ${i.code} ${i.path} ${i.message}`),
      );
      report.batches.push({ level, file, batch, issues });
    }
    report.coverage[level] = {
      words: wanted.size,
      covered: [...covered].filter((word) => wanted.has(word)).length,
      missing: [...wanted].filter((word) => !covered.has(word)),
      repeated,
    };
  }
  return report;
}
