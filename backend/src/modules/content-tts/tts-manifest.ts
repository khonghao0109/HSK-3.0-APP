import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { canonicalJson } from '../../common/utils/canonical-json';
import { kokoroPhones } from './kokoro-phones';
import {
  CARRIERS,
  CUT,
  cutBetweenPauses,
  needsCarrier,
  SHORT_TEXT_SYLLABLES,
} from './kokoro-short-text';

/**
 * Sinh audio offline cho nội dung đã duyệt (Q184/Q508) bằng Kokoro v1.1-zh.
 *
 * Manifest liệt kê từng file audio theo `sourceKey`. Script chỉ chạy khi
 * `review.status = "approved"` có người duyệt, ngày và `contentSha256` khớp nội
 * dung (giống lô nghĩa P1), trừ `--draft` để nghe thử trước khi duyệt. Đầu ra mp3 (media pipeline chỉ nhận mp3/wav) đặt
 * tên ổn định theo `sourceKey`; `checksums.json` ghi sha256 của file và của
 * đầu vào để chạy lại không sinh lại file đã có.
 */

export interface TtsTurn {
  /** Speaker id của Kokoro v1.1-zh. */
  readonly voice: number;
  readonly text: string;
  /** Cách đọc ép cho mọi chữ, sau biến điệu: `yi2 ge5 shu1bao1`, 哪儿 là `nar3`. */
  readonly pinyinTone: string;
}

export interface TtsItem {
  readonly sourceKey: string;
  /** Một giọng: `voice` + `text` + `pinyinTone`. Hội thoại nhiều giọng: `turns`. */
  readonly voice?: number;
  readonly text?: string;
  readonly pinyinTone?: string;
  readonly turns?: readonly TtsTurn[];
  /** Nghỉ giữa các lượt thoại, mili giây. */
  readonly breakMs?: number;
  /** Đọc cả mục nhiều lần (đề thi: "Mỗi đoạn được đọc hai lần"). */
  readonly repeat?: { readonly times: number; readonly pauseMs: number };
}

export interface TtsManifest {
  readonly schemaVersion: 1;
  readonly manifestId: string;
  readonly provider: 'kokoro';
  readonly language: 'zh-CN';
  readonly dataSource: {
    readonly code: string;
    readonly name: string;
    readonly version: string;
    readonly license: string;
    readonly attribution: string;
  };
  review: {
    status: 'pending' | 'approved' | 'changes_requested';
    reviewer: string | null;
    reviewedAt: string | null;
    contentSha256: string | null;
  };
  readonly items: readonly TtsItem[];
}

export interface ChecksumEntry {
  readonly file: string;
  readonly sha256: string;
  readonly bytes: number;
  readonly inputSha256: string;
  readonly voices: readonly number[];
  readonly provider: string;
  readonly generatedAt: string;
}

export type Checksums = Record<string, ChecksumEntry>;

/** Nguồn sinh audio; test dùng provider giả, máy thật dùng Kokoro. */
export interface TtsProvider {
  readonly name: string;
  synthesize(item: TtsItem): Promise<Buffer>;
}

export class TtsError extends Error {}

const SOURCE_KEY = /^[a-z0-9][a-z0-9:._-]{0,127}$/u;
/** 3–57 giọng nữ (zf_*), 58–102 giọng nam (zm_*); 0–2 là giọng tiếng Anh. */
const FIRST_VOICE = 3;
const LAST_VOICE = 102;
const DATE = /^\d{4}-\d{2}-\d{2}$/u;
const MAX_TEXT = 1000;

export function manifestContentSha256(manifest: TtsManifest): string {
  const { manifestId, provider, language, dataSource, items } = manifest;
  return createHash('sha256')
    .update(
      canonicalJson({ manifestId, provider, language, dataSource, items }),
    )
    .digest('hex');
}

/** Mọi thứ quyết định âm thanh: đổi một thứ là phải sinh lại. */
export function itemInputSha256(item: TtsItem): string {
  const { breakMs = 0, repeat = null } = item;
  return createHash('sha256')
    .update(
      canonicalJson({
        engine: {
          model: [PROVIDER_NAME, SHERPA_VERSION, MODEL_FILES],
          options: GENERATION,
          speeds: [SPEED, SHORT_TEXT_SPEED],
          shortText: [SHORT_TEXT_SYLLABLES, CARRIERS, CUT],
          mp3: MP3_ARGS,
        },
        turns: turnsOf(item).map(({ voice, text, pinyinTone }) => ({
          voice,
          tokens: kokoroPhones(text, pinyinTone),
        })),
        breakMs,
        repeat,
      }),
    )
    .digest('hex');
}

export function fileNameFor(sourceKey: string): string {
  return `${sourceKey.replace(/[:]/gu, '_')}.mp3`;
}

function turnsOf(item: TtsItem): readonly TtsTurn[] {
  if (item.turns !== undefined) return item.turns;
  const { voice = -1, text = '', pinyinTone = '' } = item;
  return [{ voice, text, pinyinTone }];
}

function isIntegerIn(value: unknown, min: number, max: number): boolean {
  return (
    Number.isInteger(value) && Number(value) >= min && Number(value) <= max
  );
}

/** Mọi chữ phải có cách đọc ép, nên chữ đa âm không bao giờ đọc theo mặc định của model. */
function readingError(turn: TtsTurn): string | null {
  if (typeof turn.pinyinTone !== 'string' || turn.pinyinTone.trim() === '')
    return 'thiếu pinyinTone';
  try {
    kokoroPhones(turn.text, turn.pinyinTone);
    return null;
  } catch (error) {
    return (error as Error).message;
  }
}

export function validateManifest(raw: unknown): string[] {
  const errors: string[] = [];
  const m = raw as Partial<TtsManifest> | null;
  if (m === null || typeof m !== 'object')
    return ['manifest không phải object'];
  if (m.schemaVersion !== 1) errors.push('schemaVersion phải là 1');
  if (m.provider !== 'kokoro') errors.push('provider phải là kokoro');
  if (m.language !== 'zh-CN') errors.push('language phải là zh-CN');
  if (typeof m.manifestId !== 'string' || !SOURCE_KEY.test(m.manifestId)) {
    errors.push('manifestId không hợp lệ');
  }
  const ds = m.dataSource;
  for (const key of [
    'code',
    'name',
    'version',
    'license',
    'attribution',
  ] as const) {
    if (typeof ds?.[key] !== 'string' || ds[key].trim() === '') {
      errors.push(`dataSource.${key} bắt buộc`);
    }
  }
  if (!Array.isArray(m.items) || m.items.length === 0) {
    errors.push('items rỗng');
    return errors;
  }
  const seen = new Set<string>();
  const items: readonly TtsItem[] = m.items;
  items.forEach((item, index) => {
    const at = `items[${index}]`;
    if (
      typeof item.sourceKey !== 'string' ||
      !SOURCE_KEY.test(item.sourceKey)
    ) {
      errors.push(`${at}.sourceKey không hợp lệ`);
    } else if (seen.has(item.sourceKey)) {
      errors.push(`${at}.sourceKey trùng: ${item.sourceKey}`);
    } else {
      seen.add(item.sourceKey);
    }
    const single = item.text !== undefined || item.voice !== undefined;
    if (single === (item.turns !== undefined)) {
      errors.push(`${at}: dùng đúng một trong (voice + text) hoặc turns`);
      return;
    }
    if (item.turns?.length === 0) errors.push(`${at}.turns rỗng`);
    if (item.breakMs !== undefined && !isIntegerIn(item.breakMs, 0, 5000)) {
      errors.push(`${at}.breakMs phải là số nguyên 0–5000`);
    }
    if (
      item.repeat !== undefined &&
      !(
        isIntegerIn(item.repeat?.times, 2, 3) &&
        isIntegerIn(item.repeat?.pauseMs, 0, 10_000)
      )
    ) {
      errors.push(`${at}.repeat phải có times 2–3 và pauseMs 0–10000`);
    }
    turnsOf(item).forEach((turn, turnIndex) => {
      const where = item.turns === undefined ? at : `${at}.turns[${turnIndex}]`;
      if (!isIntegerIn(turn.voice, FIRST_VOICE, LAST_VOICE)) {
        errors.push(
          `${where}.voice phải là speaker id tiếng Trung của Kokoro (${FIRST_VOICE}–${LAST_VOICE})`,
        );
      }
      if (
        typeof turn.text !== 'string' ||
        turn.text.trim() === '' ||
        turn.text.length > MAX_TEXT
      ) {
        errors.push(`${where}.text rỗng hoặc dài quá ${MAX_TEXT}`);
        return;
      }
      const reading = readingError(turn);
      if (reading !== null) errors.push(`${where}.pinyinTone: ${reading}`);
    });
  });
  return errors;
}

/** Chỉ văn bản đã duyệt mới được sinh audio. */
export function approvalErrors(manifest: TtsManifest): string[] {
  const review = manifest.review;
  const errors: string[] = [];
  if (review?.status !== 'approved') errors.push('review.status chưa approved');
  if (typeof review?.reviewer !== 'string' || review.reviewer.trim() === '') {
    errors.push('thiếu review.reviewer');
  }
  if (typeof review?.reviewedAt !== 'string' || !DATE.test(review.reviewedAt)) {
    errors.push('review.reviewedAt phải là YYYY-MM-DD');
  }
  if (review?.contentSha256 !== manifestContentSha256(manifest)) {
    errors.push(
      'review.contentSha256 không khớp nội dung (nội dung đổi sau khi duyệt)',
    );
  }
  return errors;
}

export interface TtsRunOptions {
  readonly outputDir: string;
  readonly checksumsPath: string;
  readonly dryRun: boolean;
  /** Sinh bản nghe thử từ manifest chưa duyệt; không dùng để nạp. */
  readonly draft?: boolean;
  readonly now: () => Date;
  readonly log?: (line: string) => void;
}

export interface TtsRunResult {
  readonly generated: string[];
  readonly skipped: string[];
  readonly planned: string[];
  /** Lý do chưa được sinh thật (dry-run vẫn chạy để PO xem trước). */
  readonly approvalErrors: string[];
}

function sha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

function readChecksums(path: string): Checksums {
  return existsSync(path)
    ? (JSON.parse(readFileSync(path, 'utf8')) as Checksums)
    : {};
}

/**
 * Idempotent: bỏ qua item khi file đã có, sha256 khớp `checksums.json` và đầu
 * vào không đổi. Ghi `checksums.json` sau mỗi file để dừng giữa chừng
 * vẫn giữ được phần đã sinh.
 */
export async function runTts(
  manifest: TtsManifest,
  provider: TtsProvider,
  options: TtsRunOptions,
): Promise<TtsRunResult> {
  const invalid = validateManifest(manifest);
  if (invalid.length > 0) throw new TtsError(invalid.join('; '));
  const unapproved = approvalErrors(manifest);
  // Dry-run được chạy trước khi duyệt để PO xem kế hoạch; sinh thật thì bắt buộc đã duyệt,
  // trừ bản nháp để nghe thử.
  if (unapproved.length > 0 && !options.dryRun && options.draft !== true) {
    throw new TtsError(unapproved.join('; '));
  }

  const log = options.log ?? (() => undefined);
  const checksums = readChecksums(options.checksumsPath);
  const result: TtsRunResult = {
    generated: [],
    skipped: [],
    planned: [],
    approvalErrors: unapproved,
  };
  if (!options.dryRun) mkdirSync(options.outputDir, { recursive: true });

  for (const item of manifest.items) {
    const file = fileNameFor(item.sourceKey);
    const path = join(options.outputDir, file);
    const inputSha256 = itemInputSha256(item);
    const known = checksums[item.sourceKey];
    if (
      known !== undefined &&
      known.inputSha256 === inputSha256 &&
      existsSync(path) &&
      sha256(readFileSync(path)) === known.sha256
    ) {
      result.skipped.push(item.sourceKey);
      continue;
    }
    if (options.dryRun) {
      result.planned.push(item.sourceKey);
      log(`dry-run: sẽ sinh ${file}`);
      continue;
    }
    const audio = await provider.synthesize(item);
    if (audio.length === 0) throw new TtsError(`${item.sourceKey}: audio rỗng`);
    writeFileSync(path, audio);
    checksums[item.sourceKey] = {
      file,
      sha256: sha256(audio),
      bytes: audio.length,
      inputSha256,
      voices: [...new Set(turnsOf(item).map((turn) => turn.voice))],
      provider: provider.name,
      generatedAt: options.now().toISOString().slice(0, 10),
    };
    writeFileSync(
      options.checksumsPath,
      `${JSON.stringify(sortKeys(checksums), null, 2)}\n`,
    );
    result.generated.push(item.sourceKey);
    log(`đã sinh ${file} (${audio.length} byte)`);
  }
  return result;
}

function sortKeys(checksums: Checksums): Checksums {
  return Object.fromEntries(
    Object.keys(checksums)
      .sort()
      .map((key) => [key, checksums[key]]),
  );
}

export const PROVIDER_NAME = 'kokoro-multi-lang-v1_1';
/** Bản đã ghim ở docs/content/tts-provider-comparison.md; lexicon và espeak-ng-data không dùng. */
const MODEL_FILES: Readonly<Record<string, string>> = {
  'model.onnx':
    '99db0bc8fd0c5033d249fe922db16768b71b4a6b26cfd93d206fbf66c76efb5f',
  'voices.bin':
    'e64a5a581d8c2a350d848f51c3121657cd83aa07ed6109172177345874a7244c',
  'tokens.txt':
    '931ab2df2400cd65d580a22402024c2347ced8ae9ea300e545144b1aacc48e14',
};
const SPEED = 1;
/** Trong câu dẫn, từ được đọc theo nhịp câu (~0,25 giây/âm tiết): chậm lại cho người học. */
const SHORT_TEXT_SPEED = 0.8;
/** Bản ghim trong package.json. */
const SHERPA_VERSION = '2.0.4';
const GENERATION = {
  silenceScale: 1,
  // Mặc định cắt lượt tại dấu phẩy rồi đọc rời từng đoạn.
  extra: { min_words_in_sentence: 1000 },
};
/** mono, 48 kbit/s; `bitexact` và bỏ metadata để cùng đầu vào ra cùng byte. */
const MP3_ARGS =
  '-ac 1 -c:a libmp3lame -b:a 48k -map_metadata -1 -fflags +bitexact -flags:a +bitexact -f mp3';

export interface KokoroEngine {
  readonly sampleRate: number;
  generate(
    tokens: readonly string[],
    speaker: number,
    speed: number,
  ): Promise<Float32Array>;
}

/** Đọc từng lượt theo `pinyinTone`, nối với khoảng nghỉ, nén mp3. */
export function kokoroProvider(
  engine: KokoroEngine,
  encode: (samples: Float32Array, rate: number) => Promise<Buffer> = encodeMp3,
): TtsProvider {
  const silence = (ms: number) =>
    new Float32Array(Math.round((ms / 1000) * engine.sampleRate));
  async function speak(turn: TtsTurn, key: string): Promise<Float32Array> {
    const generate = async (tokens: string[], speed: number) => {
      const samples = await engine.generate(tokens, turn.voice, speed);
      if (!samples.some((sample) => sample !== 0))
        throw new TtsError(`${key}: audio câm`);
      return samples;
    };
    const tokens = kokoroPhones(turn.text, turn.pinyinTone);
    const syllables = turn.pinyinTone.match(/\d/gu)?.length ?? 0;
    if (!needsCarrier(tokens, syllables)) return generate(tokens, SPEED);
    const mark = /[.!?]$/u.test(tokens[tokens.length - 1]) ? [] : ['.'];
    for (const { before, after } of CARRIERS) {
      const take = await generate(
        [...before, ' ', ...tokens, ...mark, ' ', ...after],
        SHORT_TEXT_SPEED,
      );
      const cut = cutBetweenPauses(take, engine.sampleRate, syllables);
      if (cut !== null) return cut;
    }
    throw new TtsError(
      `${key}: không cắt được "${turn.text}" khỏi câu dẫn, đổi giọng hoặc viết thành câu dài hơn`,
    );
  }
  return {
    name: PROVIDER_NAME,
    async synthesize(item) {
      const once: Float32Array[] = [];
      for (const turn of turnsOf(item)) {
        const samples = await speak(turn, item.sourceKey);
        if (once.length > 0) once.push(silence(item.breakMs ?? 0));
        once.push(samples);
      }
      const { times, pauseMs } = item.repeat ?? { times: 1, pauseMs: 0 };
      const parts = Array.from({ length: times }, (_, i) =>
        i === 0 ? once : [silence(pauseMs), ...once],
      ).flat();
      const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
      let offset = 0;
      for (const part of parts) {
        all.set(part, offset);
        offset += part.length;
      }
      return encode(all, engine.sampleRate);
    },
  };
}

/** Phần của sherpa-onnx-node 2.0.4 được dùng; gói không kèm type. */
interface Sherpa {
  OfflineTts: {
    createAsync(config: object): Promise<{
      sampleRate: number;
      generateAsync(request: object): Promise<{ samples: Float32Array }>;
    }>;
  };
}

/** Nạp Kokoro từ máy dev; từ chối thư mục không đúng bản model đã ghim. */
export async function loadKokoro(modelDir: string): Promise<KokoroEngine> {
  const path = (file: string) => join(modelDir, file);
  for (const [file, expected] of Object.entries(MODEL_FILES)) {
    if (!existsSync(path(file)))
      throw new TtsError(`thiếu ${file} trong ${modelDir}`);
    if (sha256(readFileSync(path(file))) !== expected)
      throw new TtsError(`${file} không đúng bản đã ghim`);
  }
  // Specifier là biến: devDependency này không có type và không có trong image production.
  const specifier: string = 'sherpa-onnx-node';
  const { default: sherpa } = (await import(specifier)) as { default: Sherpa };
  const tts = await sherpa.OfflineTts.createAsync({
    model: {
      kokoro: {
        model: path('model.onnx'),
        voices: path('voices.bin'),
        tokens: path('tokens.txt'),
      },
      // Một luồng: cộng dồn số thực theo cùng thứ tự ở mọi lượt.
      numThreads: 1,
      provider: 'cpu',
    },
    maxNumSentences: 1,
    silenceScale: 1,
  });
  return {
    sampleRate: tts.sampleRate,
    async generate(tokens, speaker, speed) {
      const { samples } = await tts.generateAsync({
        text: '',
        enableExternalBuffer: false,
        generationConfig: {
          sid: speaker,
          speed,
          tokens: [tokens],
          ...GENERATION,
        },
      });
      return samples;
    },
  };
}

/** PCM float sang mp3 qua pipe của ffmpeg trên máy dev. */
export function encodeMp3(
  samples: Float32Array,
  sampleRate: number,
  ffmpeg = 'ffmpeg',
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const args = `-v error -f f32le -ar ${sampleRate} -ac 1 -i pipe:0 ${MP3_ARGS} pipe:1`;
    const child = spawn(ffmpeg, args.split(' '), {
      stdio: ['pipe', 'pipe', 'inherit'],
    });
    const chunks: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.on('error', (error) =>
      reject(new TtsError(`không chạy được ffmpeg: ${error.message}`)),
    );
    // ffmpeg thoát sớm thì mã thoát nói lý do.
    child.stdin.on('error', () => undefined);
    child.on('close', (code) =>
      code === 0
        ? resolve(Buffer.concat(chunks))
        : reject(new TtsError(`ffmpeg thoát với mã ${code}`)),
    );
    child.stdin.end(
      Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength),
    );
  });
}
