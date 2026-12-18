import { createHash } from 'node:crypto';
import {
  existsSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, join, resolve } from 'node:path';

import { textbookSeeddataPaths } from '../content-pilot/import-textbook-grade';

/**
 * CONTENT-CLOSE: kế hoạch nạp dữ liệu demo bằng một lệnh. Mỗi bước là một lệnh
 * `scripts/content/*` hay `scripts/dictionary/*` có sẵn (bản thân đã idempotent); sổ ghi bước nào xong để lượt sau
 * chạy tiếp từ bước lỗi. Không đọc nội dung seeddata ở đây, chỉ ghép đường dẫn và xem kích thước, giờ sửa.
 */
export const LOAD_GROUPS = [
  'textbook',
  'textbook-audio',
  'key-text-audio',
  'meanings',
  'hsk1-topic',
  'exams',
  'kokoro-audio',
  'dictionary-extras',
] as const;
export type LoadGroup = (typeof LOAD_GROUPS)[number];
export type LoadStep = {
  key: string;
  group: LoadGroup;
  /** Nhóm khác cũng cần bước này: `--only` nhóm nào cũng có, nạp cả hai vẫn chỉ chạy một lần. */
  also?: LoadGroup;
  /** Đường dẫn tương đối với `scripts/content/`. */
  script: string;
  args: string[];
  /** File hay thư mục ngoài repo mà bước đọc; đổi kích thước hay giờ sửa thì chạy lại. */
  inputs?: string[];
  /** Đọc dữ liệu mà các bước khác vừa ghi, hoặc file cố định, nên lượt nào cũng chạy (lệnh tự idempotent). */
  always?: boolean;
};

export class DemoLoadError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const TEXTBOOK_GRADES = [1, 2, 3, 4, 5, 6] as const;
/** Q497: sửa lỗi nhận chữ của danh sách từ cấp 6 (tương đối với `backend/`). */
const GRADE_6_OVERLAY = 'content/textbook/hsk2-grade-6.overlay.json';
/** Overlay của một cấp giáo trình: đường dẫn tuyệt đối, hoặc tương đối với `backend/` (cấp 6). */
export function textbookOverlay(
  seeddataRoot: string,
  grade: number,
  hasFile: (path: string) => boolean,
): string | undefined {
  if (grade === 6) return GRADE_6_OVERLAY;
  const path = join(
    seeddataRoot,
    'TuVung_nguphap_baikhoa',
    `HSK${grade}`,
    'bai_khoa.vi-overlay.json',
  );
  return hasFile(path) ? path : undefined;
}
const EXAM_LEVELS = [1, 2, 3] as const;
const EXAM_PAPERS = [1, 2, 3, 4, 5, 6] as const;

type LoadOptions = {
  readonly seeddataRoot: string;
  /** Nơi ghi sổ và file trung gian; ngoài repo. */
  readonly workDir: string;
  readonly hasFile: (path: string) => boolean;
  /** Đường dẫn tương đối với `backend/`, theo thứ tự nạp. */
  readonly meaningBatches: readonly string[];
  readonly examBanks: readonly string[];
  readonly only?: readonly string[];
  /** `false`: bỏ 18 đề mẫu HSK 3.0 lấy từ seeddata (`--no-sample-exams`). */
  readonly sampleExams?: boolean;
  /** Bài khoá chủ đề HSK1 theo thứ tự; bài cuối giữ nháp. */
  readonly pilotLessons: readonly string[];
  /** Thư mục ảnh ghép của đề, có `raw/` chứa ảnh bài (`--images-root`). */
  readonly imagesRoot?: string;
  /** Thư mục mp3 Kokoro, mỗi manifest một thư mục con (`--kokoro-root`, Q536). */
  readonly kokoroRoot?: string;
};
const KOKORO_WORDS = 'kokoro-hsk1-words';
const KOKORO_MOCK_01 = 'kokoro-mock-01-listening';
const kokoroManifest = (name: string) => `content/hsk1/audio/${name}.json`;

const wants = (options: LoadOptions, ...groups: LoadGroup[]) =>
  options.only === undefined || groups.some((g) => options.only?.includes(g));

/** Phần không nạp vì thiếu tham số; báo ở cuối, không tính là lỗi. */
export function skippedParts(options: LoadOptions): string[] {
  return [
    ...(options.imagesRoot === undefined &&
    wants(options, 'hsk1-topic', 'kokoro-audio')
      ? ['ảnh Bài 1 và đề mock-01 (cần --images-root)']
      : []),
    ...(options.kokoroRoot === undefined &&
    wants(options, 'hsk1-topic', 'kokoro-audio')
      ? ['audio Kokoro và đề mock-01 đủ 40 câu (cần --kokoro-root)']
      : []),
  ];
}

export function buildLoadSteps(options: LoadOptions): LoadStep[] {
  const { seeddataRoot, workDir, only, imagesRoot, kokoroRoot } = options;
  for (const group of only ?? [])
    if (!(LOAD_GROUPS as readonly string[]).includes(group))
      throw new DemoLoadError(
        'group_unknown',
        `--only ${group}: chỉ nhận ${LOAD_GROUPS.join(', ')}`,
      );
  const steps: LoadStep[] = [];
  for (const grade of TEXTBOOK_GRADES) {
    const overlay = textbookOverlay(seeddataRoot, grade, options.hasFile);
    const common = [
      '--seeddata-root',
      seeddataRoot,
      '--grade',
      String(grade),
      ...(overlay === undefined ? [] : ['--overlay', overlay]),
    ];
    const ledger = ['--ledger', join(workDir, `audio-g${grade}.json`)];
    const { vocab, lessons } = textbookSeeddataPaths(seeddataRoot, grade);
    steps.push(
      {
        key: `textbook:g${grade}`,
        group: 'textbook',
        script: 'import-textbook-grade.ts',
        args: [...common, '--publish', '--continue-on-error'],
        inputs: [vocab, lessons],
      },
      {
        key: `textbook-audio:g${grade}`,
        group: 'textbook-audio',
        script: 'import-textbook-audio.ts',
        args: [...common, ...ledger],
        inputs: [vocab, join(vocab, '../audio')],
      },
    );
    // Q497: cấp 6 chưa có bài khoá.
    if (grade !== 6)
      steps.push({
        key: `key-text-audio:g${grade}`,
        group: 'key-text-audio',
        script: 'import-textbook-audio.ts',
        args: [...common, '--key-text', ...ledger],
        inputs: [lessons, join(lessons, '../audio')],
      });
  }
  for (const file of options.meaningBatches)
    steps.push({
      key: `meanings:${file.replace(/^content\//u, '')}`,
      group: 'meanings',
      ...(file.startsWith('content/hsk1/') ? { also: 'hsk1-topic' } : {}),
      script: 'import-hsk1-meanings.ts',
      args: ['--file', file],
    });
  for (const [index, file] of options.pilotLessons.entries())
    steps.push({
      key: `hsk1-topic:${basename(file, '.json')}`,
      group: 'hsk1-topic',
      script: 'import-pilot-content.ts',
      // Bài cuối chờ duyệt để demo thao tác xuất bản trong CMS.
      args: [
        '--file',
        file,
        index === options.pilotLessons.length - 1
          ? '--publish-parts'
          : '--publish',
      ],
    });
  const examOut = join(workDir, 'hsk30-exam');
  const examLedger = ['--ledger', join(workDir, 'exam-ledger.json')];
  if (imagesRoot !== undefined)
    steps.push(
      {
        key: 'lesson-images:01',
        group: 'hsk1-topic',
        script: 'import-hsk1-lesson-images.ts',
        args: [
          '--file',
          'content/hsk1/media/lesson-01-images.json',
          '--lesson',
          'hsk1-pilot-l01-chao-hoi-gioi-thieu',
          '--images',
          join(imagesRoot, 'raw'),
          '--ledger',
          join(workDir, 'lesson-images.json'),
        ],
        inputs: [join(imagesRoot, 'raw')],
      },
      {
        key: 'exam:mock-01',
        group: 'hsk1-topic',
        also: 'kokoro-audio',
        script: 'import-hsk1-exam.ts',
        args: [
          '--file',
          'content/hsk1/exam/mock-01.json',
          '--images',
          imagesRoot,
          ...examLedger,
          '--publish',
          ...(kokoroRoot === undefined
            ? []
            : [
                '--question-audio',
                kokoroManifest(KOKORO_MOCK_01),
                '--audio-dir',
                join(kokoroRoot, KOKORO_MOCK_01),
              ]),
        ],
        inputs: [
          imagesRoot,
          ...(kokoroRoot === undefined
            ? []
            : [join(kokoroRoot, KOKORO_MOCK_01)]),
        ],
      },
    );
  // Manifest chỉ có từ mà giáo trình không có bản thu, nên nạp trước hay sau audio giáo trình đều được.
  if (kokoroRoot !== undefined)
    steps.push({
      key: 'kokoro-audio:hsk1-words',
      group: 'kokoro-audio',
      script: 'import-kokoro-words.ts',
      args: [
        '--manifest',
        kokoroManifest(KOKORO_WORDS),
        '--audio-dir',
        join(kokoroRoot, KOKORO_WORDS),
        '--ledger',
        join(workDir, 'kokoro-words.json'),
      ],
      inputs: [join(kokoroRoot, KOKORO_WORDS)],
    });
  // Q536: bản demo cũng nạp đề lấy từ seeddata; bản phát hành thật cần đề có giấy phép.
  if (options.sampleExams !== false) {
    steps.push({
      key: 'exam-convert',
      group: 'exams',
      script: 'convert-hsk30-exam.ts',
      args: ['--source', join(seeddataRoot, 'Dethi'), '--out', examOut],
      inputs: EXAM_LEVELS.map((level) =>
        join(seeddataRoot, 'Dethi', `HSK3.0_HSK${level}_DeThi`),
      ),
    });
    for (const level of EXAM_LEVELS)
      for (const paper of EXAM_PAPERS) {
        const name = `hsk${level}-De0${paper}`;
        steps.push({
          key: `exam:${name}`,
          group: 'exams',
          script: 'import-hsk1-exam.ts',
          args: [
            '--file',
            join(examOut, 'exam', `${name}.json`),
            '--images',
            join(examOut, 'png'),
            ...examLedger,
            '--level',
            `HSK${level}`,
            '--data-source',
            'HSK30_EXAM_SAMPLE_V1',
            '--publish',
          ],
        });
      }
  }
  for (const file of options.examBanks)
    steps.push({
      key: `exam:${basename(file, '.json')}`,
      group: 'exams',
      script: 'import-hsk1-exam.ts',
      args: ['--file', file, ...examLedger, '--level', 'HSK1', '--publish'],
    });
  // Sau mọi đề: liên kết câu hỏi ↔ từ đích, ngữ pháp đọc id câu trong sổ đề.
  steps.push(
    {
      key: 'grammar',
      group: 'hsk1-topic',
      also: 'exams',
      script: 'grammar-links.ts',
      args: ['import', ...examLedger],
      always: true,
    },
    // Sau giáo trình: giáo trình thêm từ mới, nạp trước thì các từ đó thiếu âm Hán Việt và lượng từ.
    {
      key: 'dictionary:hanzi-info',
      group: 'dictionary-extras',
      script: '../dictionary/import-hanzi-info.ts',
      args: [],
      always: true,
    },
    {
      key: 'dictionary:measure-words',
      group: 'dictionary-extras',
      script: '../dictionary/import-measure-words.ts',
      args: [],
      always: true,
    },
  );
  return only === undefined
    ? steps
    : steps.filter(
        ({ group, also }) =>
          only.includes(group) || (also !== undefined && only.includes(also)),
      );
}

/** Mọi file của `path` kèm kích thước và giờ sửa; không đọc nội dung (seeddata có 1,3 GB). */
function listing(path: string): string[] {
  if (!existsSync(path)) return [`${path}|thiếu`];
  if (statSync(path).isDirectory())
    return readdirSync(path)
      .sort()
      .flatMap((name) => listing(join(path, name)));
  const { size, mtimeMs } = statSync(path);
  return [`${path}|${size}|${Math.round(mtimeMs)}`];
}

/** Script, tham số, nội dung file `--file`, `--overlay`, manifest Kokoro và danh sách file ngoài repo: đổi thì bước chạy lại. */
export function stepFingerprint(step: LoadStep, backendRoot: string): string {
  const hash = createHash('sha256').update(
    JSON.stringify([step.script, step.args, (step.inputs ?? []).map(listing)]),
  );
  for (const flag of [
    '--file',
    '--overlay',
    '--manifest',
    '--question-audio',
  ]) {
    const index = step.args.indexOf(flag);
    if (index === -1) continue;
    const path = resolve(backendRoot, step.args[index + 1]);
    if (existsSync(path)) hash.update(readFileSync(path));
  }
  return hash.digest('hex');
}

export type LoadLedgerStep = {
  /** `incomplete`: chạy xong nhưng còn bỏ sót (xem `note`), lượt sau chạy lại. */
  status: 'done' | 'incomplete' | 'failed';
  code: number;
  runs: number;
  /** Script, tham số và nội dung file vào; đổi thì chạy lại. */
  fingerprint: string;
  startedAt: string;
  seconds: number;
  note?: string;
  /** JSON tổng kết bước in ra cuối cùng. */
  summary: unknown;
};
export type LoadLedger = {
  /** API + DB đích: sổ của môi trường khác bị từ chối. */
  environment: string;
  steps: Record<string, LoadLedgerStep>;
};
export type LoadOutcome = { failed: string | null; incomplete: string[] };

/** Các script nạp thoát 0 dù còn bài chưa xuất bản hay audio chưa gắn; đọc từ tổng kết. */
export function incompleteReason(summary: unknown): string | null {
  if (typeof summary !== 'object' || summary === null) return null;
  const row = summary as Record<string, unknown>;
  const totals = (row.totals ?? {}) as Record<string, unknown>;
  const left: [string, unknown][] = [
    ['blockedDraftWords', row.blockedDraftWords],
    [
      'skippedLessons',
      Array.isArray(row.skippedLessons) ? row.skippedLessons.length : 0,
    ],
    ...['missing', 'invalid', 'wordNotFound', 'blockNotFound'].map(
      (key): [string, unknown] => [key, totals[key]],
    ),
  ];
  const reasons = left.flatMap(([key, count]) =>
    typeof count === 'number' && count > 0 ? [`${key}=${count}`] : [],
  );
  return reasons.length > 0 ? reasons.join(', ') : null;
}

/** Bước lỗi dừng ngay; bước bỏ sót vẫn đi tiếp và được báo ở cuối. */
export async function runLoadSteps(
  steps: readonly LoadStep[],
  options: {
    readonly ledgerPath: string;
    readonly environment: string;
    readonly fingerprint: (step: LoadStep) => string;
    readonly execute: (
      step: LoadStep,
    ) => Promise<{ code: number; summary: unknown }>;
    readonly log: (line: string) => void;
  },
): Promise<LoadOutcome> {
  const { ledgerPath, environment, log } = options;
  const ledger: LoadLedger = existsSync(ledgerPath)
    ? (JSON.parse(readFileSync(ledgerPath, 'utf8')) as LoadLedger)
    : { environment, steps: {} };
  if (ledger.environment !== environment)
    throw new DemoLoadError(
      'ledger_environment_mismatch',
      `Sổ ${ledgerPath} là của ${ledger.environment}, không phải ${environment}`,
    );
  const save = () => {
    writeFileSync(`${ledgerPath}.tmp`, `${JSON.stringify(ledger, null, 2)}\n`);
    renameSync(`${ledgerPath}.tmp`, ledgerPath);
  };
  save();
  const incomplete: string[] = [];
  for (const [index, step] of steps.entries()) {
    const at = `[${index + 1}/${steps.length}] ${step.key}`;
    const known = ledger.steps[step.key];
    const fingerprint = options.fingerprint(step);
    if (
      !step.always &&
      known?.status === 'done' &&
      known.fingerprint === fingerprint
    ) {
      log(`${at}: đã xong, bỏ qua`);
      continue;
    }
    log(`${at}: chạy`);
    const started = new Date();
    const { code, summary } = await options.execute(step);
    const seconds = Math.round((Date.now() - started.getTime()) / 1000);
    const note = code === 0 ? incompleteReason(summary) : null;
    ledger.steps[step.key] = {
      status: code !== 0 ? 'failed' : note ? 'incomplete' : 'done',
      code,
      runs: (known?.runs ?? 0) + 1,
      fingerprint,
      startedAt: started.toISOString(),
      seconds,
      ...(note ? { note } : {}),
      summary,
    };
    save();
    const result =
      code !== 0 ? `LỖI exit ${code}` : note ? `còn thiếu ${note}` : 'xong';
    log(`${at}: ${result} (${seconds}s)`);
    if (code !== 0) return { failed: step.key, incomplete };
    if (note) incomplete.push(`${step.key}: ${note}`);
  }
  return { failed: null, incomplete };
}
