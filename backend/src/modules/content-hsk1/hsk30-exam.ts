import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import sharp from 'sharp';

import { IMPORTED_EXAM_TAG } from './exam-bank';
import type {
  DemoTest,
  ExamAudio,
  ExamFile,
  ExamImage,
  ExamPart,
  ExamQuestion,
  ExamSection,
} from './import-exam';

/**
 * M4.6b: chuyển một đề mẫu HSK 3.0 (`seeddata/Dethi/HSK3.0_HSK{1,2,3}_DeThi/data/De0N.json`)
 * thành `ExamFile` mà `importExam` đọc. Nạp Đọc, Viết `text_exact` và (cấp 1–3, Q387)
 * Nghe kèm một mp3 cho cả phần; `free_writing` và Nghe cấp 4–6 vào `skipped[]`. Q370: bộ dùng chung đáp án giữ đúng số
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
export interface AudioJob {
  readonly key: string;
  /** Đường dẫn tương đối tới thư mục cấp (`assets/De0N/<file>.mp3`). */
  readonly source: string;
  readonly owner: ImageJob['owner'];
}
export interface ConvertedPaper {
  readonly file: ExamFile;
  readonly images: readonly ImageJob[];
  readonly audios: readonly AudioJob[];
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

const SKILL_ORDER = ['listening', 'reading', 'writing'] as const;
type Hsk30Skill = (typeof SKILL_ORDER)[number];
const SECTION_TITLE = {
  listening: 'Nghe',
  reading: 'Đọc',
  writing: 'Viết',
} as const;
/** Q387: cấp 4–6 chưa nạp Nghe (còn `cloze` ở phần Đọc). */
const LISTENING_MAX_LEVEL = 3;
/** Đề bài in ra của câu Nghe: không bao giờ chứa lời được đọc. */
const LISTENING_INSTRUCTION: Record<string, string> = {
  'SC-01': 'Nghe và chọn tranh phù hợp.',
  'SC-11': 'Nghe câu hỏi và chọn câu trả lời phù hợp.',
  'SC-12': 'Nghe hội thoại và chọn câu trả lời đúng.',
  'SC-13': 'Nghe đoạn ngắn và chọn câu trả lời đúng.',
  'SC-14': 'Nghe đoạn dài và chọn câu trả lời đúng.',
  'PM-01': 'Nghe và chọn tranh phù hợp.',
};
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

/**
 * Lời thoại của một câu Nghe. Câu ghép cặp: `stem` là đoạn được nghe (nhóm chứa lời
 * của cả bộ). Câu chọn đáp án: lời của nhóm, rồi `stem` nếu là câu hỏi được đọc thêm.
 */
function heardLines(q: Hsk30Question, group: Hsk30Group) {
  const lines =
    q.archetype === 'pool_match'
      ? []
      : [...group.context.paragraphs, ...group.context.dialogues];
  const asked =
    q.stem && !lines.some((line) => line.zh === q.stem?.zh) ? q.stem : null;
  return { lines, asked };
}

function script(
  { lines, asked }: ReturnType<typeof heardLines>,
  level: number,
): string {
  const shown = lines.map((line) => show(line, level));
  if (asked)
    shown.push(`${lines.length > 0 ? '问：' : ''}${show(asked, level)}`);
  return shown.length > 0 ? `Lời thoại:\n${shown.join('\n')}\n\n` : '';
}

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
    Hsk30Skill,
    { part: ExamPart & { questions: ExamQuestion[] }; id: string }[]
  >();
  let audio: AudioJob | null = null;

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
    const heard = q.section === 'listening' && level <= LISTENING_MAX_LEVEL;
    if (
      !heard &&
      (q.section === 'listening' ||
        group.section === 'listening' ||
        group.group_kind === 'audio_set')
    ) {
      skip('listening_deferred');
      continue;
    }
    // Một mp3 phát cả phần Nghe, nên thiếu một câu là hỏng cả phần: dừng, không bỏ.
    if (
      heard &&
      (!['single_choice', 'pool_match'].includes(q.archetype) ||
        !LISTENING_INSTRUCTION[q.hsk_type])
    )
      fail(`dạng câu Nghe chưa hỗ trợ: ${q.archetype} ${q.hsk_type}`);
    if (q.archetype === 'free_writing') {
      skip('free_writing_not_auto_graded');
      continue;
    }
    if (
      (!heard && q.section !== 'reading' && q.section !== 'writing') ||
      !['single_choice', 'pool_match', 'text_exact'].includes(q.archetype)
    ) {
      skip('unsupported_archetype');
      continue;
    }
    const skill = q.section;
    const spoken = heard ? heardLines(q, group) : null;
    const explanation = `${spoken ? script(spoken, level) : ''}${
      q.explanation?.vi?.trim() || fail('thiếu explanation.vi')
    }`;
    const instruction = heard
      ? LISTENING_INSTRUCTION[q.hsk_type]
      : PART_INSTRUCTION[q.hsk_type];
    const answer = q.expected_answer.trim() || fail('thiếu đáp án');
    const sourceKey = `${IMPORTED_EXAM_TAG}:${code}:q${String(q.question_number).padStart(3, '0')}`;

    const passage = [...group.context.paragraphs, ...group.context.dialogues]
      .map((line) => show(line, level))
      .join(' ');
    let prompt = heard
      ? `Câu ${q.question_number}. ${instruction}`
      : [passage, q.stem ? show(q.stem, level) : ''].filter(Boolean).join(' ');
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
      if (imagePool && heard && q.archetype === 'single_choice') {
        // Ba tranh riêng của một câu (Q350): ghép thành ảnh của chính câu đó.
        imageKey = `${IMPORTED_EXAM_TAG}-${code}-q${q.question_number}`;
        images.push({
          key: imageKey,
          layout: 'pool',
          labels: labelled.map((o) => o.label),
          sources: labelled.map((o) => assetPath(o.image ?? '', paperDir)),
          altVi: `Tranh ${labelled.map((o) => o.label).join(', ')} của câu ${q.question_number}`,
          owner: {
            paperCode: source.paper_code,
            questionNumber: q.question_number,
          },
        });
      } else if (imagePool) {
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
      if (!prompt) prompt = instruction ?? fail('thiếu đề bài');
    }

    const question: ExamQuestion = {
      sourceKey,
      type,
      prompt,
      imageKey,
      options,
      answer: { optionId: type === 'mcq' ? optionId(answer) : '' },
      ...(acceptedTexts ? { acceptedTexts } : {}),
      transcript: spoken
        ? [...spoken.lines, ...(spoken.asked ? [spoken.asked] : [])]
        : null,
      explanation,
      difficulty: level,
      tags: [IMPORTED_EXAM_TAG, q.hsk_type.toLowerCase()],
    };

    if (heard) {
      audio ??= {
        key: `${IMPORTED_EXAM_TAG}-${code}-listening`,
        source: assetPath(
          source.listening_audio ?? fail('thiếu listening_audio'),
          paperDir,
        ),
        owner: {
          paperCode: source.paper_code,
          questionNumber: q.question_number,
        },
      };
    }

    // Một nhóm đề cho mỗi bộ dùng chung đáp án; câu lẻ gom theo phần của nguồn.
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
          instruction: instruction ?? '',
          imageKey: partImageKey,
          questions: [],
        },
      };
      list.push(current);
    }
    current.part.questions.push(question);
  }

  const examSections: ExamSection[] = SKILL_ORDER.filter((skill) =>
    sections.has(skill),
  ).map((skill) => ({
    skill,
    title: SECTION_TITLE[skill],
    instruction: '',
    ...(skill === 'listening' && audio ? { audioKey: audio.key } : {}),
    parts: (sections.get(skill) ?? []).map((entry) => entry.part),
  }));
  const counts = examSections.map((section) => ({
    title: section.title,
    count: section.parts.reduce((n, part) => n + part.questions.length, 0),
  }));
  const demo: DemoTest = {
    // Đề có Nghe dùng khoá mới: sổ cũ giữ đề Đọc–Viết đã xuất bản, importer không sửa nó.
    sourceKey: `${IMPORTED_EXAM_TAG}:${code}-${audio ? 'nghe-' : ''}doc-viet`,
    title: `HSK 3.0 · Đề mẫu ${paperDir.replace(/\D/gu, '').padStart(2, '0')}`,
    instruction: `Đề mẫu HSK 3.0 chính thức: ${counts.map((c) => `${c.title} ${c.count} câu`).join(', ')}.`,
    // 1 phút/câu; điểm đạt = 60% điểm tối đa (100 điểm/phần, test-publish-blockers).
    durationMinutes: counts.reduce((n, c) => n + c.count, 0),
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
    audios: audio ? [audio] : [],
    skipped,
  };
}

const sha256 = (bytes: Buffer) =>
  createHash('sha256').update(bytes).digest('hex');
const TILE = 360;
const GAP = 16;
/** Nét của nhãn, không dùng `<text>`: image `tools` nạp bản demo không có font nên chữ ra ô vuông. */
const LABEL_STROKES: Readonly<Record<string, string>> = {
  A: 'M26 44L34 24L42 44M29 37H39',
  B: 'M28 24V44M28 24H35a5 5 0 0 1 0 10H28M35 34a5 5 0 0 1 0 10H28',
  C: 'M41 28A10 10 0 1 0 41 40',
  D: 'M28 24V44H32a10 10 0 0 0 0-20Z',
  E: 'M40 24H29V44H40M29 34H38',
  F: 'M40 24H29V44M29 34H38',
};

export const labelBadge = (strokes: string) =>
  `<svg width="${TILE}" height="${TILE}" xmlns="http://www.w3.org/2000/svg"><circle cx="34" cy="34" r="24" fill="#0D3152"/><path d="${strokes}" fill="none" stroke="#fff" stroke-width="4"/></svg>`;

/** mp3 của cả phần Nghe, chép nguyên byte (Q387: không cắt, không mã hoá lại). */
export function renderExamAudio(
  job: AudioJob,
  levelDir: string,
  outDir: string,
): ExamAudio {
  const path = join(levelDir, job.source);
  if (!existsSync(path))
    throw new Hsk30SourceError(
      job.owner.paperCode,
      job.owner.questionNumber,
      `thiếu file mp3 ${job.source}`,
    );
  const bytes = readFileSync(path);
  const file = `${job.key}.mp3`;
  writeFileSync(join(outDir, file), bytes);
  return { key: job.key, file, sha256: sha256(bytes) };
}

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
        const strokes = LABEL_STROKES[label];
        if (strokes === undefined)
          throw new Hsk30SourceError(
            job.owner.paperCode,
            job.owner.questionNumber,
            `chưa có nét vẽ cho nhãn "${label}"`,
          );
        const badge = Buffer.from(labelBadge(strokes));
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
