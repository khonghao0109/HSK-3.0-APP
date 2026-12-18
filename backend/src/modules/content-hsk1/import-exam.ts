import { createHash } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { canonicalJson } from '../../common/utils/canonical-json';

/**
 * Nạp đề thi thử HSK1 (lát cắt 23/11, PO 18/11/2026) qua API CMS, không ghi DB
 * trực tiếp. Trình tự: ảnh ghép → media ingestion (alt tiếng Việt, Q350) → câu
 * hỏi `draft` → đề "Đọc" `draft` + cấu trúc. Idempotent theo P3: sổ
 * `sourceKey → id` (ledger, một file cho mỗi môi trường) và `contentHash`
 * của revision; câu đã có nhưng nội dung khác thì dừng, không tự sửa.
 * Câu Nghe nạp vào ngân hàng câu hỏi nhưng không đưa vào đề Đọc (Q351).
 */

export interface ExamOption {
  readonly id: string;
  readonly text: string;
}
export interface ExamQuestion {
  readonly sourceKey: string;
  readonly type: 'mcq' | 'fill_blank';
  readonly prompt: string;
  readonly imageKey: string | null;
  readonly options: readonly ExamOption[];
  /** `mcq`: phương án đúng; `fill_blank` bỏ qua field này. */
  readonly answer: { readonly optionId: string };
  /** Chỉ `fill_blank` (M4.6b, text_exact của đề HSK 3.0). */
  readonly acceptedTexts?: readonly string[];
  readonly transcript: unknown;
  readonly explanation: string;
  readonly difficulty: number;
  readonly tags: readonly string[];
}
export interface ExamPart {
  readonly key: string;
  readonly title: string;
  readonly instruction: string;
  readonly imageKey: string | null;
  readonly questions: readonly ExamQuestion[];
}
export type ExamSkill = 'listening' | 'reading' | 'writing';
export interface ExamSection {
  readonly skill: ExamSkill;
  readonly title: string;
  readonly instruction: string;
  /** Q387: khoá trong `audios[]`; chỉ phần Nghe có. */
  readonly audioKey?: string;
  readonly parts: readonly ExamPart[];
}
export interface ExamImage {
  readonly key: string;
  readonly altVi: string;
  /** File trong `imagesDir`; mặc định `<key>.png`. */
  readonly file?: string;
  /** sha256 của file png; importer kiểm trước khi tải lên (M4.6b). */
  readonly sha256?: string;
  /** sha256 của ảnh nguồn (webp) đã ghép/đổi thành file này. */
  readonly sourceSha256?: readonly string[];
}
export interface ExamAudio {
  readonly key: string;
  /** File mp3 trong `imagesDir`. */
  readonly file: string;
  readonly sha256: string;
}
export interface ExamFile {
  /** Câu tự soạn: người duyệt ghi `approved` (Q493); đề mẫu không có. */
  readonly review?: { readonly status: string };
  readonly test: { readonly sourceKey: string };
  readonly demoTests: readonly DemoTest[];
  readonly images: readonly ExamImage[];
  readonly audios?: readonly ExamAudio[];
  readonly sections: readonly ExamSection[];
}
export interface DemoTest {
  readonly sourceKey: string;
  readonly title: string;
  readonly instruction: string;
  readonly durationMinutes: number;
  readonly passScore: number;
  readonly sections: readonly ExamSkill[];
}

export interface ExamLedger {
  media: Record<string, { id: number; sha256: string }>;
  questions: Record<string, { id: number; payloadSha256: string }>;
  tests: Record<string, { id: number }>;
}

export interface ExamImportDeps {
  readonly apiBaseUrl: string;
  readonly adminToken: string;
  readonly fetchImpl?: typeof fetch;
  readonly log?: (line: string) => void;
  readonly sleep?: (ms: number) => Promise<void>;
}
/** Q459/Q536: mỗi câu Nghe một mp3, khoá là `sourceKey` của câu. */
export interface AudioFiles {
  readonly dir: string;
  readonly dataSourceCode: string;
  readonly files: Readonly<
    Record<string, { readonly file: string; readonly sha256: string }>
  >;
}
export interface ExamImportOptions {
  readonly file: ExamFile;
  readonly questionAudio?: AudioFiles;
  readonly imagesDir: string;
  readonly ledgerPath: string;
  readonly dataSourceCode: string;
  readonly levelCode: string;
  readonly dryRun: boolean;
}

export class ExamImportError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Sends a request and, on 429, waits `Retry-After` seconds (15 when missing or
 * invalid) and sends the same request again, at most 20 times in all; the
 * last response is returned as is. Shared by every content importer (M2.13h).
 * Safe to resend: the throttler guard refuses the request before any handler
 * runs, so a 429 changed nothing on the server.
 */
export async function sendRetrying429(
  send: () => Promise<Response>,
  label: string,
  log: ((line: string) => void) | undefined,
  sleep: ((ms: number) => Promise<void>) | undefined,
): Promise<Response> {
  for (let attempt = 1; ; attempt += 1) {
    const response = await send();
    if (response.status !== 429 || attempt >= 20) return response;
    const retryAfter = Number(response.headers.get('retry-after'));
    const seconds =
      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 15;
    log?.(`${label} → 429, chờ ${seconds}s`);
    await (sleep ?? defaultSleep)(seconds * 1000);
  }
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const sha256 = (value: Buffer | string) =>
  createHash('sha256').update(value).digest('hex');

export function readLedger(path: string): ExamLedger {
  if (!existsSync(path)) return { media: {}, questions: {}, tests: {} };
  return JSON.parse(readFileSync(path, 'utf8')) as ExamLedger;
}

function writeLedger(path: string, ledger: ExamLedger) {
  // Ghi rồi đổi tên: tiến trình bị dừng giữa chừng không làm hỏng sổ.
  writeFileSync(`${path}.tmp`, `${JSON.stringify(ledger, null, 2)}\n`);
  renameSync(`${path}.tmp`, path);
}

/**
 * Bỏ đề có phần Nghe không phát được: không có mp3 chung của phần (Q387) và lượt nạp không kèm mp3 từng
 * câu (Q459). Câu của phần đó vẫn vào ngân hàng ở `draft`.
 */
export function playableExam(
  file: ExamFile,
  hasQuestionAudio: boolean,
): ExamFile {
  const silent = file.sections.some(
    ({ skill, audioKey }) => skill === 'listening' && audioKey === undefined,
  );
  if (hasQuestionAudio || !silent) return file;
  return {
    ...file,
    demoTests: file.demoTests.filter(
      ({ sections }) => !sections.includes('listening'),
    ),
  };
}

/** Body `POST /admin/cms/questions`; câu chọn tranh gắn ảnh riêng qua `imageId`. */
export function questionPayload(
  question: ExamQuestion,
  skill: ExamSection['skill'],
  levelId: number,
  imageId: number | null,
  audioId: number | null = null,
) {
  return {
    type: question.type,
    skill,
    levelId,
    content: question.prompt,
    ...(question.type === 'fill_blank'
      ? {
          answers: {},
          correctAnswer: { acceptedTexts: [...(question.acceptedTexts ?? [])] },
        }
      : {
          answers: { options: question.options },
          correctAnswer: { optionId: question.answer.optionId },
        }),
    explanation: question.explanation,
    objective: null,
    difficulty: question.difficulty,
    audioId,
    imageId,
    tags: [...question.tags],
  };
}

export class Api {
  constructor(private readonly deps: ExamImportDeps) {}

  async request(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<unknown> {
    const isForm = body instanceof FormData;
    // Ingestion còn idempotent theo key, nên gửi lại sau 429 cũng an toàn.
    const response = await sendRetrying429(
      () => this.send(method, path, body, headers, isForm),
      `${method} ${path}`,
      this.deps.log,
      this.deps.sleep,
    );
    return this.parse(method, path, response);
  }

  private send(
    method: string,
    path: string,
    body: unknown,
    headers: Record<string, string>,
    isForm: boolean,
  ): Promise<Response> {
    return (this.deps.fetchImpl ?? fetch)(`${this.deps.apiBaseUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.deps.adminToken}`,
        accept: 'application/json',
        ...(body === undefined || isForm
          ? {}
          : { 'content-type': 'application/json' }),
        ...headers,
      },
      ...(body === undefined
        ? {}
        : { body: isForm ? (body as FormData) : JSON.stringify(body) }),
    });
  }

  private async parse(
    method: string,
    path: string,
    response: Response,
  ): Promise<unknown> {
    const text = await response.text();
    const payload: unknown = text.length > 0 ? JSON.parse(text) : null;
    if (!response.ok || !isRecord(payload) || payload.success !== true) {
      const error =
        isRecord(payload) && isRecord(payload.error) ? payload.error : {};
      throw new ExamImportError(
        typeof error.code === 'string' ? error.code : `HTTP_${response.status}`,
        `${typeof error.message === 'string' ? error.message : 'API lỗi'} (${method} ${path})`,
        response.status,
      );
    }
    this.deps.log?.(`${method} ${path} → ${response.status}`);
    return payload.data;
  }
}

async function findId(
  api: Api,
  path: string,
  field: string,
  value: string,
): Promise<number> {
  for (let page = 1; page <= 20; page += 1) {
    const data = await api.request(
      'GET',
      `${path}${path.includes('?') ? '&' : '?'}page=${page}&limit=100`,
    );
    const rows = Array.isArray(data) ? data : [];
    for (const row of rows) {
      if (isRecord(row) && row[field] === value && typeof row.id === 'number') {
        return row.id;
      }
    }
    if (rows.length < 100) break;
  }
  throw new ExamImportError(
    'not_found',
    `Không tìm thấy ${field}=${value} ở ${path}`,
  );
}

export interface ExamImportResult {
  readonly media: Record<string, number>;
  readonly questions: Record<string, number>;
  readonly tests: Record<string, number>;
  readonly created: { media: number; questions: number; tests: number };
}

const audioKeyOf = (sourceKey: string) => `audio:${sourceKey}`;

function requireMedia(ids: Record<string, number>, key: string): number {
  const id = ids[key];
  if (id === undefined) throw new ExamImportError('media_missing', key);
  return id;
}

export async function importExam(
  deps: ExamImportDeps,
  options: ExamImportOptions,
): Promise<ExamImportResult> {
  const api = new Api(deps);
  const log = deps.log ?? (() => undefined);
  const ledger = readLedger(options.ledgerPath);
  const created = { media: 0, questions: 0, tests: 0 };
  const save = () => {
    if (!options.dryRun) writeLedger(options.ledgerPath, ledger);
  };

  const heard = options.questionAudio;
  const listening = options.file.sections
    .filter(({ skill }) => skill === 'listening')
    .flatMap(({ parts }) => parts.flatMap((part) => part.questions));
  const silent = listening.find(
    ({ sourceKey }) => heard !== undefined && !heard.files[sourceKey],
  );
  if (silent !== undefined)
    throw new ExamImportError('question_audio_missing', silent.sourceKey);

  const levelData = await api.request('GET', '/levels');
  const levels: unknown[] = Array.isArray(levelData) ? levelData : [];
  const level = levels.find(
    (row) => isRecord(row) && row.code === options.levelCode,
  );
  if (!isRecord(level) || typeof level.id !== 'number') {
    throw new ExamImportError(
      'level_missing',
      `Thiếu level ${options.levelCode}`,
    );
  }
  const levelId = level.id;
  const sourceId = (code: string) =>
    findId(api, '/admin/cms/data-sources?eligibleFor=media', 'code', code);
  const dataSourceId = await sourceId(options.dataSourceCode);
  const audioSourceId = heard && (await sourceId(heard.dataSourceCode));

  // 1. Ảnh ghép, mp3 phần Nghe và mp3 từng câu → media (Idempotency-Key = sha256 nội dung + alt).
  const mediaIds: Record<string, number> = {};
  const uploads = [
    ...options.file.images.map((image) => ({
      key: image.key,
      fileName: image.file ?? `${image.key}.png`,
      expectedSha256: image.sha256,
      kind: 'image',
      dir: options.imagesDir,
      dataSourceId,
      mimeType: 'image/png',
      altVi: image.altVi,
    })),
    ...(options.file.audios ?? []).map((audio) => ({
      key: audio.key,
      fileName: audio.file,
      expectedSha256: audio.sha256,
      kind: 'audio',
      mimeType: 'audio/mpeg',
      altVi: null,
      dir: options.imagesDir,
      dataSourceId,
    })),
    ...(heard === undefined || audioSourceId === undefined
      ? []
      : listening.map(({ sourceKey }) => ({
          key: audioKeyOf(sourceKey),
          fileName: heard.files[sourceKey].file,
          expectedSha256: heard.files[sourceKey].sha256,
          kind: 'audio',
          mimeType: 'audio/mpeg',
          altVi: null,
          dir: heard.dir,
          dataSourceId: audioSourceId,
        }))),
  ];
  for (const upload of uploads) {
    const { fileName, altVi } = upload;
    const bytes = readFileSync(join(upload.dir, fileName));
    const digest = sha256(bytes);
    if (
      upload.expectedSha256 !== undefined &&
      upload.expectedSha256 !== digest
    ) {
      throw new ExamImportError(
        `${upload.kind}_sha256_mismatch`,
        `${fileName}: sha256 ${digest} khác manifest ${upload.expectedSha256}`,
      );
    }
    const known = ledger.media[upload.key];
    if (known !== undefined && known.sha256 === digest) {
      mediaIds[upload.key] = known.id;
      continue;
    }
    if (options.dryRun) {
      log(`dry-run: sẽ nạp media ${upload.key}`);
      continue;
    }
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(bytes)], { type: upload.mimeType }),
      fileName,
    );
    const key = `hsk1-exam-${sha256(`${digest}\n${altVi ?? upload.mimeType}`).slice(0, 48)}`;
    const alt = altVi === null ? '' : `&altText=${encodeURIComponent(altVi)}`;
    const data = await api.request(
      'POST',
      `/admin/cms/media/ingestions?dataSourceId=${upload.dataSourceId}${alt}`,
      form,
      { 'idempotency-key': key },
    );
    const media = isRecord(data) && isRecord(data.media) ? data.media : null;
    if (media === null || typeof media.id !== 'number') {
      throw new ExamImportError(
        'invalid_api_response',
        'ingestion thiếu media.id',
      );
    }
    ledger.media[upload.key] = { id: media.id, sha256: digest };
    mediaIds[upload.key] = media.id;
    created.media += 1;
    save();
  }

  // 2. Câu hỏi draft (cả Nghe và Đọc vào ngân hàng câu hỏi).
  const questionIds: Record<string, number> = {};
  for (const section of options.file.sections) {
    for (const part of section.parts) {
      for (const question of part.questions) {
        const imageId =
          question.imageKey === null
            ? null
            : (mediaIds[question.imageKey] ?? null);
        if (question.imageKey !== null && imageId === null && !options.dryRun) {
          throw new ExamImportError(
            'image_missing',
            `${question.sourceKey}: thiếu ảnh`,
          );
        }
        const audioId = mediaIds[audioKeyOf(question.sourceKey)] ?? null;
        const payload = questionPayload(
          question,
          section.skill,
          levelId,
          imageId,
          audioId,
        );
        const payloadSha256 = sha256(canonicalJson(payload));
        const known = ledger.questions[question.sourceKey];
        if (known !== undefined) {
          // Câu đã nạp trước khi có audio, ngoài audio không đổi gì: thêm audio bằng một revision.
          const gainsAudio =
            audioId !== null &&
            known.payloadSha256 ===
              sha256(canonicalJson({ ...payload, audioId: null }));
          if (known.payloadSha256 !== payloadSha256 && !gainsAudio) {
            throw new ExamImportError(
              'question_changed',
              `${question.sourceKey} (id ${known.id}) đã nạp với nội dung khác; tạo revision qua CMS rồi cập nhật sổ`,
            );
          }
          const current = await api.request(
            'GET',
            `/admin/cms/questions/${known.id}`,
          );
          if (!isRecord(current) || current.id !== known.id) {
            throw new ExamImportError(
              'question_missing',
              `${question.sourceKey}: không đọc được id ${known.id}`,
            );
          }
          if (gainsAudio && !options.dryRun) {
            await api.request(
              'POST',
              `/admin/cms/questions/${known.id}/revisions`,
              payload,
            );
            ledger.questions[question.sourceKey] = {
              id: known.id,
              payloadSha256,
            };
            save();
          }
          questionIds[question.sourceKey] = known.id;
          continue;
        }
        if (options.dryRun) {
          log(`dry-run: sẽ tạo câu ${question.sourceKey}`);
          continue;
        }
        const data = await api.request('POST', '/admin/cms/questions', payload);
        const record =
          isRecord(data) && isRecord(data.question) ? data.question : data;
        if (!isRecord(record) || typeof record.id !== 'number') {
          throw new ExamImportError(
            'invalid_api_response',
            'create question thiếu id',
          );
        }
        ledger.questions[question.sourceKey] = { id: record.id, payloadSha256 };
        questionIds[question.sourceKey] = record.id;
        created.questions += 1;
        save();
      }
    }
  }

  // 3. Đề demo draft + cấu trúc.
  const testIds: Record<string, number> = {};
  for (const demo of options.file.demoTests) {
    let testId = ledger.tests[demo.sourceKey]?.id;
    if (testId === undefined) {
      if (options.dryRun) {
        log(`dry-run: sẽ tạo đề ${demo.title}`);
        continue;
      }
      const data = await api.request('POST', '/admin/cms/tests', {
        levelId,
        title: demo.title,
        instruction: demo.instruction,
        duration: demo.durationMinutes,
        passScore: demo.passScore,
      });
      const record = isRecord(data) && isRecord(data.test) ? data.test : data;
      if (!isRecord(record) || typeof record.id !== 'number') {
        throw new ExamImportError(
          'invalid_api_response',
          'create test thiếu id',
        );
      }
      testId = record.id;
      ledger.tests[demo.sourceKey] = { id: testId };
      created.tests += 1;
      save();
    }
    testIds[demo.sourceKey] = testId;
    if (options.dryRun) continue;
    const current = await api.request('GET', `/admin/cms/tests/${testId}`);
    const test =
      isRecord(current) && isRecord(current.test) ? current.test : current;
    if (!isRecord(test) || typeof test.updatedAt !== 'string') {
      throw new ExamImportError(
        'invalid_api_response',
        'GET test thiếu updatedAt',
      );
    }
    if (test.status !== 'draft') {
      log(
        `đề ${demo.sourceKey} không còn draft (${String(test.status)}), bỏ qua cấu trúc`,
      );
      continue;
    }
    const sections = options.file.sections
      .filter((section) => demo.sections.includes(section.skill))
      .map((section) => ({
        skill: section.skill,
        title: section.title,
        instruction: section.instruction,
        ...(section.audioKey === undefined
          ? {}
          : { audioId: requireMedia(mediaIds, section.audioKey) }),
        groups: section.parts.map((part) => ({
          title: part.title,
          instruction: part.instruction,
          audioId: null,
          imageId:
            part.imageKey === null ? null : (mediaIds[part.imageKey] ?? null),
          questionIds: part.questions.map((question) => {
            const id = questionIds[question.sourceKey];
            if (id === undefined) {
              throw new ExamImportError('question_missing', question.sourceKey);
            }
            return id;
          }),
        })),
      }));
    await api.request('PUT', `/admin/cms/tests/${testId}/structure`, {
      expectedUpdatedAt: test.updatedAt,
      sections,
    });
  }

  return { media: mediaIds, questions: questionIds, tests: testIds, created };
}

/** Q371: PO duyệt cả nguồn đề mẫu HSK 3.0, từng file không có phần `review`. */
const APPROVED_SAMPLE_SOURCE = 'HSK30_EXAM_SAMPLE_V1';

/**
 * M4.6: duyệt và xuất bản câu hỏi rồi đề của một file đã nạp, qua đúng route CMS
 * (review `approved` → publish). Chạy lại bỏ qua phần đã xuất bản; câu đã archive thì dừng.
 */
export async function publishExam(
  deps: ExamImportDeps,
  options: {
    readonly file: ExamFile;
    readonly ledgerPath: string;
    readonly dataSourceCode: string;
  },
): Promise<{ questions: number; tests: number }> {
  if (
    options.file.review?.status !== 'approved' &&
    options.dataSourceCode !== APPROVED_SAMPLE_SOURCE
  )
    throw new ExamImportError(
      'file_not_approved',
      'Chỉ xuất bản file có review.status = approved',
    );
  const api = new Api(deps);
  const ledger = readLedger(options.ledgerPath);
  const published = { questions: 0, tests: 0 };
  const read = async (path: string, sourceKey: string) => {
    const data = await api.request('GET', path);
    if (!isRecord(data) || typeof data.status !== 'string')
      throw new ExamImportError(
        'invalid_api_response',
        `${sourceKey}: ${path}`,
      );
    return data;
  };
  // Phần không nằm trong đề nào giữ nháp (mock-01: câu Nghe chưa có audio); ngân hàng câu không có đề thì lấy hết.
  const { demoTests } = options.file;
  const sections = options.file.sections.filter(
    ({ skill }) =>
      demoTests.length === 0 ||
      demoTests.some((demo) => demo.sections.includes(skill)),
  );
  for (const question of sections.flatMap((section) =>
    section.parts.flatMap((part) => part.questions),
  )) {
    const { sourceKey } = question;
    const id = ledger.questions[sourceKey]?.id;
    if (id === undefined)
      throw new ExamImportError('question_missing', `${sourceKey} chưa nạp`);
    const current = await read(`/admin/cms/questions/${id}`, sourceKey);
    if (current.status === 'published') continue;
    // Mới nhất trước (AdminQuestionDetailDto).
    const revisions: unknown[] = Array.isArray(current.revisions)
      ? current.revisions
      : [];
    const latest = revisions[0];
    if (
      current.status !== 'draft' ||
      !isRecord(latest) ||
      typeof latest.id !== 'number'
    )
      throw new ExamImportError(
        'question_not_publishable',
        `${sourceKey} (id ${id}): ${String(current.status)}`,
      );
    const reviews: unknown[] = Array.isArray(latest.reviews)
      ? latest.reviews
      : [];
    const decision = isRecord(reviews[0]) ? reviews[0].decision : undefined;
    if (decision !== undefined && decision !== 'approved')
      throw new ExamImportError(
        'question_changes_requested',
        `${sourceKey} (id ${id}): ${JSON.stringify(decision)}`,
      );
    const base = `/admin/cms/questions/${id}/revisions/${latest.id}`;
    if (decision !== 'approved')
      await api.request('POST', `${base}/reviews`, { decision: 'approved' });
    await api.request('POST', `${base}/publish`, {});
    published.questions += 1;
  }
  for (const demo of options.file.demoTests) {
    const id = ledger.tests[demo.sourceKey]?.id;
    if (id === undefined)
      throw new ExamImportError('test_missing', `${demo.sourceKey} chưa nạp`);
    const current = await read(`/admin/cms/tests/${id}`, demo.sourceKey);
    if (current.status === 'published') continue;
    if (current.status !== 'draft')
      throw new ExamImportError(
        'test_not_publishable',
        `${demo.sourceKey} (id ${id}): ${String(current.status)}`,
      );
    await api.request('POST', `/admin/cms/tests/${id}/publish`, {
      expectedUpdatedAt: current.updatedAt,
    });
    published.tests += 1;
  }
  return published;
}
