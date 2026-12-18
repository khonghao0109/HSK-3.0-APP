import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import sharp from 'sharp';

import {
  convertHsk30Paper,
  Hsk30SourceError,
  labelBadge,
  renderExamAudio,
  renderExamImage,
  type Hsk30Group,
  type Hsk30Paper,
  type Hsk30Question,
} from './hsk30-exam';

/** Nguồn tự viết nhỏ, cùng dạng `seeddata/Dethi/HSK3.0_*` (không đọc seeddata). */
const text = (zh: string, pinyin: string) => ({ zh, pinyin, vi: 'nghĩa' });
const group = (
  id: string,
  section: string,
  part: number,
  kind: string,
  context: Partial<Hsk30Group['context']> = {},
): Hsk30Group => ({
  _id: id,
  section,
  part_number: part,
  group_kind: kind,
  context: { paragraphs: [], dialogues: [], pool: [], ...context },
});
const question = (
  n: number,
  groupId: string,
  section: string,
  part: number,
  extra: Partial<Hsk30Question>,
): Hsk30Question => ({
  group_id: groupId,
  question_number: n,
  section,
  part_number: part,
  archetype: 'single_choice',
  hsk_type: 'SC-08',
  options: [],
  expected_answer: 'A',
  answer_kind: 'letter',
  explanation: { vi: `Giải thích ${n}` },
  ...extra,
});
const choices = ['甲', '乙', '丙'].map((zh, i) => ({
  label: 'ABC'[i] ?? 'A',
  content: text(zh, ['jiǎ', 'yǐ', 'bǐng'][i] ?? ''),
}));
const wordPool = ['上午', '漂亮', '休息', '叫', '事'].map((zh, i) => ({
  label: 'ABCDE'[i] ?? 'A',
  item: text(zh, 'x'),
}));

function paper(level: number): Hsk30Paper {
  return {
    title: `HSK 3.0 Level ${level} · Official sample test`,
    paper_code: `N${level}0000`,
    listening_audio: 'https://assets.example.test/hsk-exams/0e/76e7.mp3',
    groups: [
      group('g2', 'reading', 2, 'pool_match_set', {
        pool: ['A', 'B', 'C'].map((label, i) => ({
          label,
          image_url: `https://assets.example.test/hsk-exams/a${i}/img${i}.webp`,
        })),
        pool_kind: 'image',
      }),
      group('g3', 'reading', 3, 'pool_match_set', {
        pool: wordPool,
        pool_kind: 'word',
      }),
      group('g4', 'reading', 4, 'passage_set', {
        paragraphs: [text('它叫多多。', 'tā jiào duōduō 。')],
      }),
      group('g5', 'writing', 5, 'standalone'),
      group('g6', 'writing', 6, 'standalone'),
    ],
    questions: [
      question(2, 'g2', 'reading', 2, {
        archetype: 'pool_match',
        hsk_type: 'PM-02',
        stem: text('王先生，再见。', 'wángxiānshēng ， zàijiàn 。'),
        expected_answer: 'C',
      }),
      ...['我', '你', '他', '她', '们'].map((zh, i) =>
        question(3 + i, 'g3', 'reading', 3, {
          archetype: 'pool_match',
          hsk_type: 'PM-04',
          stem: text(`${zh}（）好。`, 'x （ ） hǎo 。'),
          expected_answer: 'ABCDE'[i] ?? 'A',
        }),
      ),
      question(8, 'g4', 'reading', 4, {
        stem: text('★“多多”是：', '★ “ duōduō ” shì ：'),
        options: choices,
        expected_answer: 'B',
      }),
      question(9, 'g5', 'writing', 5, {
        archetype: 'text_exact',
        hsk_type: 'TE-02',
        stem: text('我（）车坏了。', 'wǒ （ ） chē huài le 。'),
        target_pinyin: 'de',
        expected_answer: '的',
        answer_kind: 'text',
      }),
      question(10, 'g6', 'writing', 6, {
        archetype: 'free_writing',
        hsk_type: 'FW-04',
        expected_answer: '',
        answer_kind: 'text',
        explanation: undefined,
      }),
    ],
  };
}

describe('convertHsk30Paper (M4.6b, Q369/Q370)', () => {
  const converted = convertHsk30Paper(paper(1), {
    level: 1,
    paperDir: 'De01',
  });
  const all = converted.file.sections.flatMap((s) =>
    s.parts.flatMap((p) => p.questions),
  );
  const byKey = new Map(all.map((q) => [q.sourceKey, q]));

  it('keeps reading and writing and skips free writing with a reason', () => {
    expect(converted.file.sections.map((s) => s.skill)).toEqual([
      'reading',
      'writing',
    ]);
    expect(converted.skipped).toEqual([
      {
        paperCode: 'N10000',
        questionNumber: 10,
        section: 'writing',
        hskType: 'FW-04',
        reason: 'free_writing_not_auto_graded',
      },
    ]);
    expect(all).toHaveLength(8);
    expect(converted.audios).toEqual([]);
  });

  it('derives stable sourceKeys from paper_code and question_number', () => {
    expect(all.map((q) => q.sourceKey)).toEqual(
      [2, 3, 4, 5, 6, 7, 8, 9].map(
        (n) => `hsk30:n10000:q${String(n).padStart(3, '0')}`,
      ),
    );
    expect(byKey.get('hsk30:n10000:q008')?.tags).toEqual(['hsk30', 'sc-08']);
  });

  it('maps a word pool to shared options and keeps a pool with no spare option (Q370)', () => {
    const part = converted.file.sections[0]?.parts.find((p) =>
      p.questions.some((q) => q.sourceKey === 'hsk30:n10000:q003'),
    );
    expect(part?.questions).toHaveLength(5);
    for (const q of part?.questions ?? []) {
      expect(q.options).toEqual([
        { id: 'opt-a', text: '上午 (x)' },
        { id: 'opt-b', text: '漂亮 (x)' },
        { id: 'opt-c', text: '休息 (x)' },
        { id: 'opt-d', text: '叫 (x)' },
        { id: 'opt-e', text: '事 (x)' },
      ]);
    }
    expect(part?.questions.map((q) => q.answer.optionId)).toEqual([
      'opt-a',
      'opt-b',
      'opt-c',
      'opt-d',
      'opt-e',
    ]);
  });

  it('turns an image pool into one composite image on the part', () => {
    const q = byKey.get('hsk30:n10000:q002');
    expect(q).toMatchObject({
      type: 'mcq',
      prompt: '王先生，再见。 (wángxiānshēng， zàijiàn。)',
      options: [
        { id: 'opt-a', text: 'A' },
        { id: 'opt-b', text: 'B' },
        { id: 'opt-c', text: 'C' },
      ],
      answer: { optionId: 'opt-c' },
      explanation: 'Giải thích 2',
      difficulty: 1,
    });
    const part = converted.file.sections[0]?.parts[0];
    expect(part?.imageKey).toBe('hsk30-n10000-pool-q2');
    expect(converted.images).toEqual([
      {
        key: 'hsk30-n10000-pool-q2',
        layout: 'pool',
        labels: ['A', 'B', 'C'],
        sources: [
          'assets/De01/a0_img0.webp',
          'assets/De01/a1_img1.webp',
          'assets/De01/a2_img2.webp',
        ],
        altVi: 'Tranh A, B, C để ghép với câu',
        owner: { paperCode: 'N10000', questionNumber: 2 },
      },
    ]);
  });

  it('puts the passage in the prompt of each passage question', () => {
    expect(byKey.get('hsk30:n10000:q008')).toMatchObject({
      prompt: '它叫多多。 (tā jiào duōduō。) ★“多多”是： (★ “duōduō” shì：)',
      options: [
        { id: 'opt-a', text: '甲 (jiǎ)' },
        { id: 'opt-b', text: '乙 (yǐ)' },
        { id: 'opt-c', text: '丙 (bǐng)' },
      ],
      answer: { optionId: 'opt-b' },
    });
  });

  it('maps text_exact to fill_blank with the blank pinyin shown', () => {
    expect(byKey.get('hsk30:n10000:q009')).toMatchObject({
      type: 'fill_blank',
      prompt: '我（ de ）车坏了。 (wǒ （） chē huài le。)',
      options: [],
      acceptedTexts: ['的'],
    });
  });

  it('shows no pinyin from level 3 on', () => {
    const level3 = convertHsk30Paper(paper(3), {
      level: 3,
      paperDir: 'De02',
    });
    const q = level3.file.sections[0]?.parts
      .flatMap((p) => p.questions)
      .find((x) => x.sourceKey === 'hsk30:n30000:q008');
    expect(q?.prompt).toBe('它叫多多。 ★“多多”是：');
    expect(q?.options[0]?.text).toBe('甲');
    expect(q?.difficulty).toBe(3);
  });

  it('builds a reading-and-writing demo test titled by paper number', () => {
    expect(converted.file.test).toEqual({ sourceKey: 'hsk30:n10000' });
    expect(converted.file.demoTests).toEqual([
      {
        sourceKey: 'hsk30:n10000-doc-viet',
        title: 'HSK 3.0 · Đề mẫu 01',
        instruction: 'Đề mẫu HSK 3.0 chính thức: Đọc 7 câu, Viết 1 câu.',
        durationMinutes: 8,
        passScore: 120,
        sections: ['reading', 'writing'],
      },
    ]);
  });

  it('reports bad source data with paper code and question number', () => {
    const patched = (n: number, patch: Partial<Hsk30Question>) => {
      const base = paper(1);
      return {
        ...base,
        questions: base.questions.map((q) =>
          q.question_number === n ? { ...q, ...patch } : q,
        ),
      };
    };
    const convert = (source: Hsk30Paper) => () =>
      convertHsk30Paper(source, { level: 1, paperDir: 'De01' });
    expect(convert(patched(8, { expected_answer: 'D' }))).toThrow(
      new Hsk30SourceError('N10000', 8, 'đáp án D không có trong A, B, C'),
    );
    expect(convert(patched(2, { explanation: undefined }))).toThrow(
      new Hsk30SourceError('N10000', 2, 'thiếu explanation.vi'),
    );
    expect(convert(patched(9, { expected_answer: '' }))).toThrow(
      new Hsk30SourceError('N10000', 9, 'thiếu đáp án'),
    );
    expect(
      convert(patched(9, { stem: { zh: '我车坏了。', pinyin: 'wǒ chē' } })),
    ).toThrow(new Hsk30SourceError('N10000', 9, 'đề bài thiếu chỗ trống （）'));
  });
});

/** Q387: phần Nghe theo bảng mục 2 `hsk30-exam-structure.md` (số câu từng phần nhỏ). */
interface ListeningRun {
  readonly part: number;
  readonly type: string;
  readonly count: number;
}
const LISTENING: Record<number, readonly ListeningRun[]> = {
  1: [
    { part: 1, type: 'SC-01', count: 5 },
    { part: 2, type: 'SC-11', count: 5 },
    { part: 3, type: 'PM-01', count: 5 },
    { part: 4, type: 'SC-13', count: 5 },
  ],
  2: [
    { part: 1, type: 'SC-01', count: 5 },
    { part: 2, type: 'PM-01', count: 5 },
    { part: 2, type: 'PM-01', count: 5 },
    { part: 3, type: 'SC-12', count: 10 },
  ],
  3: [
    { part: 1, type: 'PM-01', count: 5 },
    { part: 1, type: 'PM-01', count: 5 },
    { part: 2, type: 'SC-12', count: 10 },
    { part: 3, type: 'SC-13', count: 8 },
    { part: 3, type: 'SC-14', count: 2 },
  ],
};
const images = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    label: 'ABCDEF'[i] ?? 'A',
    image_url: `https://assets.example.test/hsk-exams/${prefix}/${i}.webp`,
  }));

function listeningPaper(level: number): Hsk30Paper {
  const base = paper(level);
  const groups: Hsk30Group[] = [];
  const questions: Hsk30Question[] = [];
  let n = 100;
  for (const [index, run] of (
    LISTENING[level] ??
    LISTENING[3] ??
    []
  ).entries()) {
    const pool = run.type === 'PM-01';
    const shared = pool || run.type === 'SC-14';
    for (let i = 0; i < run.count; i += 1) {
      n += 1;
      const heard = text(`男：听力${n}。`, `nán ： tīnglì ${n} 。`);
      const asked = ['SC-12', 'SC-13', 'SC-14'].includes(run.type);
      const id = shared ? `lg${index}` : `lg${index}-${i}`;
      if (!shared || i === 0)
        groups.push(
          group(
            id,
            'listening',
            run.part,
            pool ? 'pool_match_set' : shared ? 'dialogue_set' : 'standalone',
            {
              dialogues: pool ? [] : [heard],
              pool: pool ? images(`pm${index}`, 6) : [],
            },
          ),
        );
      questions.push(
        question(n, id, 'listening', run.part, {
          archetype: pool ? 'pool_match' : 'single_choice',
          hsk_type: run.type,
          stem: asked ? text(`问题${n}？`, 'wèntí ？') : heard,
          options: pool
            ? []
            : run.type === 'SC-01'
              ? images(`sc${n}`, 3)
              : choices,
          expected_answer: 'B',
        }),
      );
    }
  }
  return {
    ...base,
    groups: [...groups, ...base.groups],
    questions: [...questions, ...base.questions],
  };
}

describe('convertHsk30Paper — phần Nghe (M4.6c, Q387)', () => {
  const convert = (level: number) =>
    convertHsk30Paper(listeningPaper(level), { level, paperDir: 'De01' });
  const listeningOf = (level: number) => {
    const section = convert(level).file.sections[0];
    if (section?.skill !== 'listening') throw new Error('thiếu phần Nghe');
    return section;
  };

  it.each([
    [1, [5, 5, 5, 5]],
    [2, [5, 10, 10]],
    [3, [10, 10, 10]],
  ])(
    'level %i keeps the listening question count of each part',
    (level, parts) => {
      const counts = new Map<string, number>();
      for (const part of listeningOf(level).parts)
        counts.set(
          part.title,
          (counts.get(part.title) ?? 0) + part.questions.length,
        );
      expect([...counts.values()]).toEqual(parts);
      expect(convert(level).skipped.map((s) => s.reason)).toEqual([
        'free_writing_not_auto_graded',
      ]);
    },
  );

  it('attaches the single paper mp3 to the listening section only', () => {
    const converted = convert(1);
    expect(converted.audios).toEqual([
      {
        key: 'hsk30-n10000-listening',
        source: 'assets/De01/0e_76e7.mp3',
        owner: { paperCode: 'N10000', questionNumber: 101 },
      },
    ]);
    expect(converted.file.sections.map((s) => [s.skill, s.audioKey])).toEqual([
      ['listening', 'hsk30-n10000-listening'],
      ['reading', undefined],
      ['writing', undefined],
    ]);
  });

  it('never prints what is heard, and keeps the script in the explanation', () => {
    const questions = listeningOf(1).parts.flatMap((p) => p.questions);
    for (const q of questions) expect(q.prompt).not.toMatch(/听力|问题/u);
    const picture = questions[0];
    expect(picture?.prompt).toBe('Câu 101. Nghe và chọn tranh phù hợp.');
    expect(picture?.explanation).toBe(
      'Lời thoại:\n男：听力101。 (nán： tīnglì 101。)\n\nGiải thích 101',
    );
    const asked = questions.find((q) => q.tags[1] === 'sc-13');
    expect(asked?.explanation).toBe(
      'Lời thoại:\n男：听力116。 (nán： tīnglì 116。)\n问：问题116？ (wèntí？)\n\nGiải thích 116',
    );
    expect(asked?.transcript).toEqual([
      text('男：听力116。', 'nán ： tīnglì 116 。'),
      text('问题116？', 'wèntí ？'),
    ]);
  });

  it('gives a picture question its own composite and a pool one shared composite', () => {
    const converted = convert(1);
    const parts = listeningOf(1).parts;
    const first = parts[0];
    expect(first?.imageKey).toBeNull();
    expect(first?.questions.map((q) => q.imageKey)).toEqual(
      [101, 102, 103, 104, 105].map((n) => `hsk30-n10000-q${n}`),
    );
    expect(first?.questions[0]?.options.map((o) => o.text)).toEqual([
      'A',
      'B',
      'C',
    ]);
    const pool = parts[2];
    expect(pool?.imageKey).toBe('hsk30-n10000-pool-q111');
    expect(pool?.questions.map((q) => q.imageKey)).toEqual(
      Array.from({ length: 5 }, () => null),
    );
    // Q370: giữ đủ 6 phương án cho 5 câu.
    expect(pool?.questions[0]?.options).toHaveLength(6);
    expect(
      converted.images.find((i) => i.key === 'hsk30-n10000-q101'),
    ).toMatchObject({ layout: 'pool', labels: ['A', 'B', 'C'] });
  });

  it('counts the listening part in the demo test and the pass score', () => {
    expect(convert(2).file.demoTests).toEqual([
      {
        sourceKey: 'hsk30:n20000-nghe-doc-viet',
        title: 'HSK 3.0 · Đề mẫu 01',
        instruction:
          'Đề mẫu HSK 3.0 chính thức: Nghe 25 câu, Đọc 7 câu, Viết 1 câu.',
        durationMinutes: 33,
        passScore: 180,
        sections: ['listening', 'reading', 'writing'],
      },
    ]);
  });

  it('keeps skipping listening from level 4 on', () => {
    const level4 = convert(4);
    expect(level4.file.sections.map((s) => s.skill)).toEqual([
      'reading',
      'writing',
    ]);
    expect(level4.audios).toEqual([]);
    expect(
      level4.skipped.filter((s) => s.reason === 'listening_deferred'),
    ).toHaveLength(30);
  });

  it('stops on a listening part that cannot be complete', () => {
    const source = listeningPaper(1);
    const run = (patch: Partial<Hsk30Paper>) => () =>
      convertHsk30Paper(
        { ...source, ...patch },
        { level: 1, paperDir: 'De01' },
      );
    expect(run({ listening_audio: undefined })).toThrow(
      new Hsk30SourceError('N10000', 101, 'thiếu listening_audio'),
    );
    expect(
      run({
        questions: source.questions.map((q) =>
          q.question_number === 106 ? { ...q, archetype: 'cloze' } : q,
        ),
      }),
    ).toThrow(
      new Hsk30SourceError(
        'N10000',
        106,
        'dạng câu Nghe chưa hỗ trợ: cloze SC-11',
      ),
    );
  });
});

describe('renderExamAudio (Q387)', () => {
  let root: string;
  const bytes = Buffer.from([0xff, 0xfb, 0x90, 0x64, 1, 2, 3]);
  const job = {
    key: 'k-listening',
    source: 'assets/De01/a.mp3',
    owner: { paperCode: 'N10000', questionNumber: 101 },
  };

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'hsk30-audio-'));
    mkdirSync(join(root, 'assets', 'De01'), { recursive: true });
    mkdirSync(join(root, 'out'));
    writeFileSync(join(root, job.source), bytes);
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('copies the mp3 byte for byte and records its digest', () => {
    const audio = renderExamAudio(job, root, join(root, 'out'));
    expect(audio).toEqual({
      key: 'k-listening',
      file: 'k-listening.mp3',
      sha256: createHash('sha256').update(bytes).digest('hex'),
    });
    expect(readFileSync(join(root, 'out', 'k-listening.mp3'))).toEqual(bytes);
  });

  it('fails with paper code and question number when the mp3 is missing', () => {
    expect(() =>
      renderExamAudio(
        { ...job, source: 'assets/De01/none.mp3' },
        root,
        join(root, 'out'),
      ),
    ).toThrow(
      new Hsk30SourceError(
        'N10000',
        101,
        'thiếu file mp3 assets/De01/none.mp3',
      ),
    );
  });
});

describe('renderExamImage (webp → png, TL phương án A)', () => {
  let root: string;
  const sha = (bytes: Buffer) =>
    createHash('sha256').update(bytes).digest('hex');
  const webp = (r: number) =>
    sharp({
      create: {
        width: 40,
        height: 30,
        channels: 3,
        background: { r, g: 0, b: 0 },
      },
    })
      .webp()
      .toBuffer();

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), 'hsk30-img-'));
    mkdirSync(join(root, 'assets', 'De01'), { recursive: true });
    mkdirSync(join(root, 'png'));
    await sharp(await webp(10)).toFile(join(root, 'assets/De01/a.webp'));
    await sharp(await webp(200)).toFile(join(root, 'assets/De01/b.webp'));
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  const owner = { paperCode: 'N10000', questionNumber: 2 };

  it('converts one webp to png and records both digests', async () => {
    const image = await renderExamImage(
      {
        key: 'one',
        layout: 'single',
        labels: [],
        sources: ['assets/De01/a.webp'],
        altVi: 'Hình',
        owner,
      },
      root,
      join(root, 'png'),
    );
    const png = readFileSync(join(root, 'png', 'one.png'));
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect(image).toEqual({
      key: 'one',
      altVi: 'Hình',
      file: 'one.png',
      sha256: sha(png),
      sourceSha256: [sha(readFileSync(join(root, 'assets/De01/a.webp')))],
    });
    expect((await sharp(png).metadata()).width).toBe(40);
  });

  it('lays out a labelled pool in one png', async () => {
    const image = await renderExamImage(
      {
        key: 'pool',
        layout: 'pool',
        labels: ['A', 'B'],
        sources: ['assets/De01/a.webp', 'assets/De01/b.webp'],
        altVi: 'Tranh A, B',
        owner,
      },
      root,
      join(root, 'png'),
    );
    expect(image.sourceSha256).toHaveLength(2);
    const meta = await sharp(join(root, 'png', 'pool.png')).metadata();
    expect(meta.format).toBe('png');
    expect(meta.width).toBeGreaterThan(meta.height ?? 0);
  });

  const pool = (key: string, labels: string[]) =>
    renderExamImage(
      {
        key,
        layout: 'pool',
        labels,
        sources: labels.map(() => 'assets/De01/a.webp'),
        altVi: 'Tranh',
        owner,
      },
      root,
      join(root, 'png'),
    );

  // The demo loader runs in an image without fonts, where <text> comes out as the same box for every letter.
  it('draws six different labels without using a font', async () => {
    await pool('letters', ['A', 'B', 'C', 'D', 'E', 'F']);
    const badges = await Promise.all(
      [0, 1, 2, 3, 4, 5].map(async (index) =>
        sha(
          await sharp(join(root, 'png', 'letters.png'))
            .extract({
              left: 16 + (index % 3) * 376,
              top: 16 + Math.floor(index / 3) * 376,
              width: 60,
              height: 60,
            })
            .raw()
            .toBuffer(),
        ),
      ),
    );
    expect(new Set(badges).size).toBe(6);
    expect(labelBadge('M0 0')).not.toContain('<text');
    await expect(pool('unknown', ['A', 'G'])).rejects.toThrow(
      new Hsk30SourceError('N10000', 2, 'chưa có nét vẽ cho nhãn "G"'),
    );
  });

  it('fails with paper code and question number when a file is missing', async () => {
    await expect(
      renderExamImage(
        {
          key: 'missing',
          layout: 'single',
          labels: [],
          sources: ['assets/De01/none.webp'],
          altVi: 'x',
          owner,
        },
        root,
        join(root, 'png'),
      ),
    ).rejects.toThrow(
      new Hsk30SourceError('N10000', 2, 'thiếu file ảnh assets/De01/none.webp'),
    );
  });
});
