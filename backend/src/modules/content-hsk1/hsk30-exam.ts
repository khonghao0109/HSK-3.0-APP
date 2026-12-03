import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import sharp from 'sharp';

import { IMPORTED_EXAM_TAG } from './exam-bank';
import type {
  DemoTest,
  ExamFile,
  ExamImage,
  ExamPart,
  ExamQuestion,
  ExamSection,
} from './import-exam';

/**
 * M4.6b: chuyển một đề mẫu HSK 3.0 (`seeddata/Dethi/HSK3.0_HSK{1,2,3}_DeThi/data/De0N.json`)
 * thành `ExamFile` mà `importExam` đọc. Q369: chỉ nạp Đọc và Viết `text_exact`;
 * Nghe và `free_writing` vào `skipped[]`. Q370: bộ dùng chung đáp án giữ đúng số
 * phương án của nguồn (tag `hsk30`). Ảnh webp được đổi sang png ở `renderExamImage`
 * (media chỉ nhận png/jpg). Đặt cạnh `import-exam.ts` vì dùng chung kiểu `ExamFile`.
 */

export interface Hsk30Text {
  readonly zh: string;
  readonly pinyin?: string;
  readonly vi?: string;
}
export interface Hsk30PoolItem {
  readonly label: string;
  readonly item?: Hsk30Text;
  readonly image_url?: string;
}
export interface Hsk30Group {
  readonly _id: string;
  readonly section: string;
  readonly part_number: number;
  readonly group_kind: string;
  readonly context: {
    readonly paragraphs: readonly Hsk30Text[];
    readonly dialogues: readonly Hsk30Text[];
    readonly pool: readonly Hsk30PoolItem[];
    readonly pool_kind?: string;
  };
}
export interface Hsk30Question {
  readonly group_id: string;
  readonly question_number: number;
  readonly section: string;
  readonly part_number: number;
  readonly archetype: string;
  readonly hsk_type: string;
  readonly stem?: Hsk30Text;
  readonly options: readonly {
    readonly label: string;
    readonly content?: Hsk30Text;
    readonly image_url?: string;
  }[];
  readonly media?: { readonly image_url?: string };
  readonly target_pinyin?: string;
  readonly expected_answer: string;
  readonly answer_kind: string;
  readonly explanation?: { readonly vi?: string };
}
export interface Hsk30Paper {
  readonly title: string;
  readonly paper_code: string;
  readonly listening_audio?: string;
  readonly groups: readonly Hsk30Group[];
  readonly questions: readonly Hsk30Question[];
}

export type SkipReason =
  | 'listening_deferred'
  | 'free_writing_not_auto_graded'
  | 'unsupported_archetype';
export interface SkippedQuestion {
  readonly paperCode: string;
  readonly questionNumber: number;
  readonly section: string;
  readonly hskType: string;
  readonly reason: SkipReason;
}
export interface ImageJob {
  readonly key: string;
  readonly layout: 'single' | 'pool';
  readonly labels: readonly string[];
  /** Đường dẫn tương đối tới thư mục cấp (`assets/De0N/<file>.webp`). */
  readonly sources: readonly string[];
  readonly altVi: string;
  readonly owner: {
    readonly paperCode: string;
    readonly questionNumber: number;
  };
}
export interface ConvertedPaper {
  readonly file: ExamFile;
  readonly images: readonly ImageJob[];
  readonly skipped: readonly SkippedQuestion[];
}

export class Hsk30SourceError extends Error {
  constructor(
    readonly paperCode: string,
    readonly questionNumber: number,
    detail: string,
  ) {
    super(`${paperCode} câu ${questionNumber}: ${detail}`);
  }
}

const SECTION_TITLE = { reading: 'Đọc', writing: 'Viết' } as const;
const PART_INSTRUCTION: Record<string, string> = {
  'PM-02': 'Đọc câu, chọn tranh phù hợp.',
  'PM-03': 'Chọn câu trả lời phù hợp trong các phương án.',
  'PM-04': 'Chọn từ thích hợp điền vào chỗ trống.',
  'PM-06': 'Chọn bộ phận chữ Hán phù hợp với hình.',
  'SC-07': 'Đọc đoạn văn rồi trả lời câu hỏi có dấu ★.',
  'SC-08': 'Đọc đoạn văn rồi trả lời câu hỏi có dấu ★.',
  'TE-02': 'Viết chữ Hán theo pinyin vào chỗ trống.',
};

/** Bỏ khoảng trắng nguồn chèn quanh dấu câu toàn khổ trong pinyin. */
const tidyPinyin = (pinyin: string) =>
  pinyin
    .replace(/\s+([，。？！：；、”）])/gu, '$1')
    .replace(/([“（])\s+/gu, '$1')
    .trim();

/** Từ cấp 3 đề thật không in pinyin. */
const show = (value: Hsk30Text, level: number) =>
  level <= 2 && value.pinyin
    ? `${value.zh} (${tidyPinyin(value.pinyin)})`
    : value.zh;

const optionId = (label: string) => `opt-${label.toLowerCase()}`;

/** `https://…/hsk-exams/e9/4e82….webp` → `assets/De01/e9_4e82….webp` (tên file đã tải về). */
export function assetPath(url: string, paperDir: string): string {
  const parts = new URL(url).pathname.split('/').filter(Boolean);
  return `assets/${paperDir}/${parts.slice(-2).join('_')}`;
}

export function convertHsk30Paper(
  source: Hsk30Paper,
  context: { readonly level: number; readonly paperDir: string },
): ConvertedPaper {
  const { level, paperDir } = context;
  const code = source.paper_code.toLowerCase();
  const groups = new Map(source.groups.map((g) => [g._id, g]));
  const skipped: SkippedQuestion[] = [];
  const images: ImageJob[] = [];
  const poolImages = new Map<string, string>();
  const sections = new Map<
    'reading' | 'writing',
    { part: ExamPart & { questions: ExamQuestion[] }; id: string }[]
  >();

  for (const q of source.questions) {
    const fail = (detail: string): never => {
      throw new Hsk30SourceError(source.paper_code, q.question_number, detail);
    };
    const skip = (reason: SkipReason) =>
      skipped.push({
        paperCode: source.paper_code,
        questionNumber: q.question_number,
        section: q.section,
        hskType: q.hsk_type,
        reason,
      });
    const group = groups.get(q.group_id) ?? fail(`không có nhóm ${q.group_id}`);
    if (
      q.section === 'listening' ||
      group.section === 'listening' ||
      group.group_kind === 'audio_set'
    ) {
      skip('listening_deferred');
      continue;
    }
    if (q.archetype === 'free_writing') {
      skip('free_writing_not_auto_graded');
      continue;
    }
    if (
      (q.section !== 'reading' && q.section !== 'writing') ||
      !['single_choice', 'pool_match', 'text_exact'].includes(q.archetype)
    ) {
      skip('unsupported_archetype');
      continue;
    }
    const explanation =
      q.explanation?.vi?.trim() || fail('thiếu explanation.vi');
    const answer = q.expected_answer.trim() || fail('thiếu đáp án');
    const sourceKey = `${IMPORTED_EXAM_TAG}:${code}:q${String(q.question_number).padStart(3, '0')}`;

    const passage = [...group.context.paragraphs, ...group.context.dialogues]
      .map((line) => show(line, level))
      .join(' ');
    let prompt = [passage, q.stem ? show(q.stem, level) : '']
      .filter(Boolean)
      .join(' ');
    let imageKey: string | null = null;
    let partImageKey: string | null = null;
    let options: { id: string; text: string }[] = [];
    let type: ExamQuestion['type'] = 'mcq';
    let acceptedTexts: string[] | undefined;

    if (q.archetype === 'text_exact') {
      type = 'fill_blank';
      acceptedTexts = [answer];
      const stemZh = q.stem?.zh ?? fail('thiếu đề bài');
      if (!/（\s*）/u.test(stemZh)) fail('đề bài thiếu chỗ trống （）');
      const zh = stemZh.replace(
        /（\s*）/u,
        `（ ${q.target_pinyin ?? fail('thiếu target_pinyin')} ）`,
      );
      prompt = show({ ...q.stem, zh }, level);
    } else {
      const labelled =
        q.archetype === 'pool_match'
          ? group.context.pool.map((p) => ({
              label: p.label,
              text: p.item ? show(p.item, level) : null,
              image: p.image_url,
            }))
          : q.options.map((o) => ({
              label: o.label,
              text: o.content ? show(o.content, level) : null,
              image: o.image_url,
            }));
      if (labelled.length < 2) fail('thiếu phương án');
      const imagePool = labelled.every((o) => o.image !== undefined);
      if (!imagePool && labelled.some((o) => o.text === null))
        fail('phương án thiếu chữ');
      options = labelled.map((o) => ({
        id: optionId(o.label),
        text: imagePool ? o.label : (o.text ?? ''),
      }));
      if (!labelled.some((o) => o.label === answer))
        fail(
          `đáp án ${answer} không có trong ${labelled.map((o) => o.label).join(', ')}`,
        );
      if (imagePool) {
        // Khoá ảnh bể = câu đầu tiên của bộ, ổn định theo paper_code.
        const known = poolImages.get(group._id);
        partImageKey =
          known ?? `${IMPORTED_EXAM_TAG}-${code}-pool-q${q.question_number}`;
        if (known === undefined) {
          poolImages.set(group._id, partImageKey);
          images.push({
            key: partImageKey,
            layout: 'pool',
            labels: labelled.map((o) => o.label),
            sources: labelled.map((o) => assetPath(o.image ?? '', paperDir)),
            altVi: `Tranh ${labelled.map((o) => o.label).join(', ')} để ghép với câu`,
            owner: {
              paperCode: source.paper_code,
              questionNumber: q.question_number,
            },
          });
        }
      }
      if (q.media?.image_url) {
        imageKey = `${IMPORTED_EXAM_TAG}-${code}-q${q.question_number}`;
        images.push({
          key: imageKey,
          layout: 'single',
          labels: [],
          sources: [assetPath(q.media.image_url, paperDir)],
          altVi: `Hình của câu ${q.question_number}`,
          owner: {
            paperCode: source.paper_code,
            questionNumber: q.question_number,
          },
        });
      }
      if (!prompt)
        prompt = PART_INSTRUCTION[q.hsk_type] ?? fail('thiếu đề bài');
    }

    const question: ExamQuestion = {
      sourceKey,
      type,
      prompt,
      imageKey,
      options,
      answer: { optionId: type === 'mcq' ? optionId(answer) : '' },
      ...(acceptedTexts ? { acceptedTexts } : {}),
      transcript: null,
      explanation,
      difficulty: level,
      tags: [IMPORTED_EXAM_TAG, q.hsk_type.toLowerCase()],
    };

    // Một nhóm đề cho mỗi bộ dùng chung đáp án; câu lẻ gom theo phần của nguồn.
    const skill = q.section;
    const partId =
      group.group_kind === 'pool_match_set'
        ? group._id
        : `part-${q.part_number}`;
    const list = sections.get(skill) ?? [];
    sections.set(skill, list);
    let current = list[list.length - 1];
    if (current?.id !== partId) {
      current = {
        id: partId,
        part: {
          key: `${skill}-${list.length + 1}`,
          title: `Phần ${q.part_number}`,
          instruction: PART_INSTRUCTION[q.hsk_type] ?? '',
          imageKey: partImageKey,
          questions: [],
        },
      };
      list.push(current);
    }
    current.part.questions.push(question);
  }

  const examSections: ExamSection[] = (['reading', 'writing'] as const)
    .filter((skill) => sections.has(skill))
    .map((skill) => ({
      skill,
      title: SECTION_TITLE[skill],
      instruction: '',
      parts: (sections.get(skill) ?? []).map((entry) => entry.part),
    }));
  const count = (skill: string) =>
    examSections
      .filter((s) => s.skill === skill)
      .reduce(
        (n, s) => n + s.parts.reduce((m, p) => m + p.questions.length, 0),
        0,
      );
  const total = count('reading') + count('writing');
  const demo: DemoTest = {
    sourceKey: `${IMPORTED_EXAM_TAG}:${code}-doc-viet`,
    title: `HSK 3.0 · Đề mẫu ${paperDir.replace(/\D/gu, '').padStart(2, '0')}`,
    instruction: `Đề mẫu HSK 3.0 chính thức, phần Đọc ${count('reading')} câu và Viết ${count('writing')} câu. Phần Nghe làm sau (Q369).`,
    // 1 phút/câu còn lại; điểm đạt = 60% điểm tối đa (100 điểm/phần, test-publish-blockers).
    durationMinutes: total,
    passScore: 60 * examSections.length,
    sections: examSections.map((s) => s.skill),
  };
  return {
    file: {
      test: { sourceKey: `${IMPORTED_EXAM_TAG}:${code}` },
      demoTests: [demo],
      images: [],
      sections: examSections,
    },
    images,
    skipped,
  };
}

const sha256 = (bytes: Buffer) =>
  createHash('sha256').update(bytes).digest('hex');
const TILE = 360;
const GAP = 16;

/** webp → png (TL phương án A); bể tranh ghép một ảnh có nhãn A/B/C… như Q350. */
export async function renderExamImage(
  job: ImageJob,
  levelDir: string,
  outDir: string,
): Promise<ExamImage> {
  const inputs = job.sources.map((relative) => {
    const path = join(levelDir, relative);
    if (!existsSync(path))
      throw new Hsk30SourceError(
        job.owner.paperCode,
        job.owner.questionNumber,
        `thiếu file ảnh ${relative}`,
      );
    return readFileSync(path);
  });
  let png: Buffer;
  if (job.layout === 'single') {
    png = await sharp(inputs[0]).png({ compressionLevel: 9 }).toBuffer();
  } else {
    const columns = Math.min(3, inputs.length);
    const rows = Math.ceil(inputs.length / columns);
    const tiles = await Promise.all(
      inputs.map(async (bytes, index) => {
        const label = job.labels[index] ?? '';
        const badge = Buffer.from(
          `<svg width="${TILE}" height="${TILE}" xmlns="http://www.w3.org/2000/svg"><circle cx="34" cy="34" r="24" fill="#0D3152"/><text x="34" y="44" font-family="Arial, Helvetica, sans-serif" font-size="28" font-weight="700" fill="#fff" text-anchor="middle">${label}</text></svg>`,
        );
        return {
          input: await sharp(bytes)
            .resize(TILE, TILE, { fit: 'contain', background: '#ffffff' })
            .composite([{ input: badge }])
            .png()
            .toBuffer(),
          left: GAP + (index % columns) * (TILE + GAP),
          top: GAP + Math.floor(index / columns) * (TILE + GAP),
        };
      }),
    );
    png = await sharp({
      create: {
        width: GAP + columns * (TILE + GAP),
        height: GAP + rows * (TILE + GAP),
        channels: 3,
        background: '#FBF7EF',
      },
    })
      .composite(tiles)
      .png({ compressionLevel: 9 })
      .toBuffer();
  }
  const file = `${job.key}.png`;
  writeFileSync(join(outDir, file), png);
  return {
    key: job.key,
    altVi: job.altVi,
    file,
    sha256: sha256(png),
    sourceSha256: inputs.map(sha256),
  };
}
