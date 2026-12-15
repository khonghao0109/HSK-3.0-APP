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

import { LESSON_EXERCISE_IMPORT_MAX_ROWS } from '../../common/validation/lesson-exercise-authoring.validator';
import { validateTopicContentBlocks } from '../../common/validation/topic-content-blocks';

import { readTextbookSeeddata } from './import-textbook-grade';
import {
  convertTextbookSeeddata,
  fixBrevePinyin,
  serializeTextbookLesson,
  TextbookSeeddataError,
} from './textbook-seeddata.converter';

const FIXTURES = join(__dirname, '../../../test/fixtures/textbook');
const load = (name: string): unknown =>
  JSON.parse(readFileSync(join(FIXTURES, name), 'utf8')) as unknown;

function convert(
  overrides: Partial<{
    vocab: unknown;
    lessons: unknown;
    from: number;
    to: number;
  }> = {},
) {
  return convertTextbookSeeddata({
    vocab: overrides.vocab ?? load('hsk1-vocab.json'),
    lessons: overrides.lessons ?? load('hsk1-lessons.json'),
    grade: 1,
    from: overrides.from ?? 1,
    to: overrides.to ?? 2,
  });
}

function issuesOf(run: () => unknown): string[] {
  try {
    run();
  } catch (error) {
    if (error instanceof TextbookSeeddataError) {
      return error.issues.map((issue) => `${issue.code} ${issue.path}`);
    }
    throw error;
  }
  throw new Error('expected TextbookSeeddataError');
}

describe('vocabulary-only grade (Q497: HSK 2.0 grade 6 has no key text yet)', () => {
  it('builds every lesson from the vocabulary alone: words and the same exercises, no key_text or grammar topic', () => {
    const input = { vocab: load('hsk1-vocab.json'), grade: 1, from: 1, to: 2 };
    const files = convertTextbookSeeddata({ ...input, lessons: null });
    const full = convertTextbookSeeddata({
      ...input,
      lessons: load('hsk1-lessons.json'),
    });
    expect(files.map((file) => file.fileName)).toEqual([
      'lesson-01.json',
      'lesson-02.json',
    ]);
    for (const [index, { content }] of files.entries()) {
      expect(content.topics.map((topic) => topic.type)).toEqual(['vocabulary']);
      expect(content.keyTexts).toEqual([]);
      expect(content.lesson).toEqual(full[index].content.lesson);
      expect(content.words).toEqual(full[index].content.words);
      expect(content.exercises).toEqual(full[index].content.exercises);
    }
  });

  it('still generates the exercises of a lesson', () => {
    const word = (id: number, han: string, pinyin: string, vi: string) => ({
      id,
      han,
      pinyin,
      vi,
      pos: 'Danh từ',
      audio: `${han}.mp3`,
      audio_file: `audio/${han}.mp3`,
    });
    const [{ content }] = convertTextbookSeeddata({
      vocab: [
        {
          bai: 'Bài 1',
          ten: '犇',
          ten_vi: 'Thử',
          tu_vung: [
            word(1, '犇', 'bēn', 'một'),
            word(2, '骉', 'biāo', 'hai'),
            word(3, '猋', 'bāo', 'ba'),
            word(4, '麤', 'cū', 'bốn'),
          ],
        },
      ],
      lessons: null,
      grade: 6,
      from: 1,
    });
    // One matching, then one meaning and one hanzi question a word.
    expect(content.exercises.map((exercise) => exercise.type)).toEqual([
      'matching',
      ...Array<string>(8).fill('mcq'),
    ]);
  });
});

describe('readTextbookSeeddata', () => {
  const root = mkdtempSync(join(tmpdir(), 'hsk-textbook-'));
  const write = (grade: number) => {
    const dir = join(root, `TuVung_nguphap_baikhoa/HSK${grade}_TuVung`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `HSK${grade}_TuVung.json`), '[]');
  };
  afterAll(() => rmSync(root, { recursive: true }));

  it('reads grade 6 without a lesson file, and takes the file once it exists', () => {
    write(6);
    expect(readTextbookSeeddata(root, 6)).toEqual({ vocab: [], lessons: null });
    const dir = join(root, 'TuVung_nguphap_baikhoa/HSK6');
    mkdirSync(dir);
    writeFileSync(join(dir, 'HSK6_data.json'), '[{}]');
    expect(readTextbookSeeddata(root, 6).lessons).toEqual([{}]);
  });

  it('still refuses another grade without its lesson file', () => {
    write(5);
    expect(() => readTextbookSeeddata(root, 5)).toThrow(/bài học/);
    expect(() => readTextbookSeeddata(root, 4)).toThrow(/từ vựng/);
  });
});

describe('convertTextbookSeeddata (M2.13a)', () => {
  it('builds one textbook file per lesson with the agreed shape', () => {
    const files = convert();
    expect(files.map((file) => file.fileName)).toEqual([
      'lesson-01.json',
      'lesson-02.json',
    ]);
    const first = files[0].content;
    expect(first).toMatchObject({
      format: 'textbook',
      formatVersion: 1,
      course: {
        code: 'HSK2_TEXTBOOK',
        kind: 'textbook',
        curriculumVersion: 'HSK_2_0',
      },
      unit: { gradeNumber: 1, volume: null, orderIndex: 1 },
      dataSource: { code: 'HSK20_TEXTBOOK_PO_V1', version: '1.0.0' },
      lesson: {
        sourceKey: 'hsk2-textbook:g1:l01',
        slug: 'hsk2-textbook-g1-l01-chao-hoi-thu-nghiem',
        title: 'Chào hỏi thử nghiệm',
        description: '犇骉',
        orderIndex: 1,
      },
    });
    expect(files[1].content.lesson.slug).toBe(
      'hsk2-textbook-g1-l02-dem-so-don-gian',
    );
    expect(first.words).toEqual([
      {
        hanzi: '犇',
        pinyin: 'bēn',
        meaningVi: 'chạy (từ thử)',
        partOfSpeech: 'động từ',
        audioRef: 't1_ben.mp3',
        topicKey: 'vocabulary',
      },
      {
        hanzi: '骉',
        pinyin: 'biāo',
        meaningVi: 'ngựa chạy (từ thử)',
        partOfSpeech: 'danh từ',
        audioRef: 't1_biao.mp3',
        topicKey: 'vocabulary',
      },
    ]);
    expect(first.topics.map((topic) => [topic.key, topic.type])).toEqual([
      ['vocabulary', 'vocabulary'],
      ['key_text', 'key_text'],
      ['grammar', 'grammar'],
    ]);
    expect(first.keyTexts).toEqual([
      {
        dialogue: true,
        paragraph: false,
        audioRef: 't1_kt1.mp3',
        hanzi: ['犇骉！', '骉犇。'],
        lineAudioRefs: 2,
      },
    ]);
  });

  it('uses only content blocks the CMS already validates', () => {
    for (const { content } of convert()) {
      for (const topic of content.topics) {
        expect(validateTopicContentBlocks(topic.type, topic.content)).toEqual(
          [],
        );
        for (const block of topic.content) {
          expect([
            'vocabulary_list',
            'dialogue',
            'text',
            'grammar_point',
          ]).toContain(block.type);
        }
      }
    }
    const [, second] = convert();
    // A paragraph has no speakers: it becomes text blocks, not a dialogue.
    expect(
      second.content.topics.find((topic) => topic.key === 'key_text')?.content,
    ).toEqual([{ type: 'text', value: '猋犇。\nBiāo bēn.\nĐoạn thử.' }]);
  });

  it('is deterministic: the same input gives byte-identical output', () => {
    const a = convert().map((file) => serializeTextbookLesson(file.content));
    const b = convert().map((file) => serializeTextbookLesson(file.content));
    expect(a).toEqual(b);
    expect(a[0].endsWith('\n')).toBe(true);
  });

  it('skips the trailing "Từ vựng bổ sung" entry', () => {
    const words = convert().flatMap((file) =>
      file.content.words.map((word) => word.hanzi),
    );
    expect(words).not.toContain('羴');
  });

  it('honours the lesson range', () => {
    expect(convert({ from: 2, to: 2 }).map((file) => file.fileName)).toEqual([
      'lesson-02.json',
    ]);
  });

  it('points at the exact field of an unknown, mistyped or empty value', () => {
    const vocab = load('hsk1-vocab.json') as Array<Record<string, unknown>>;
    const words = vocab[0].tu_vung as Array<Record<string, unknown>>;
    words[1] = { ...words[1], extra: 'x' };
    words[0] = { ...words[0], han: '  ' };
    const lessons = load('hsk1-lessons.json') as Array<Record<string, unknown>>;
    lessons[1] = { ...lessons[1], bai: '2' };
    expect(issuesOf(() => convert({ vocab, lessons }))).toEqual([
      'field_empty vocab[0].tu_vung[0].han',
      'field_unknown vocab[0].tu_vung[1].extra',
      'field_type lessons[1].bai',
    ]);
  });

  it('reports lessons present in only one of the two files', () => {
    const lessons = (
      load('hsk1-lessons.json') as Array<Record<string, unknown>>
    ).slice(0, 1);
    expect(issuesOf(() => convert({ lessons }))).toEqual([
      'lesson_missing_in_lessons vocab bai=2',
    ]);
    const vocab = (load('hsk1-vocab.json') as unknown[]).filter(
      (_, index) => index !== 1,
    );
    expect(issuesOf(() => convert({ vocab }))).toEqual([
      'lesson_missing_in_vocab lessons bai=2',
    ]);
  });

  it('keeps optional-empty seeddata fields explicit', () => {
    const [, second] = convert();
    // Empty `pos` in seeddata → no part of speech, never a guessed one.
    expect(second.content.words[1].partOfSpeech).toBeNull();
    const lessons = load('hsk1-lessons.json') as Array<Record<string, unknown>>;
    const grammar = lessons[0].ngu_phap as Array<Record<string, unknown>>;
    grammar[0] = { ...grammar[0], structure: '', meaning: '' };
    // M2.13b FIX: the example without a meaning is dropped, not an error.
    expect(convert({ lessons })[0].content.grammarExamplesSkipped).toBe(1);
    grammar[0] = { ...grammar[0], meaning: 'Câu thử.' };
    const [first] = convert({ lessons });
    const point = first.content.topics.find((t) => t.key === 'grammar')
      ?.content[0];
    // Empty structure → the chips come from the pattern.
    expect(point).toMatchObject({
      formula: [
        { role: 'key', zh: '犇', vi: '犇' },
        { role: 'key', zh: '骉', vi: '骉' },
      ],
    });
  });

  it('splits an over-long formula chip on spaces and never emits an invalid block', () => {
    const lessons = load('hsk1-lessons.json') as Array<Record<string, unknown>>;
    const grammar = lessons[0].ngu_phap as Array<Record<string, unknown>>;
    // 26 characters without "+": too long for one chip (zh ≤ 20).
    grammar[0] = { ...grammar[0], structure: 'Chủ ngữ 犇 động từ 骉 tân ngữ' };
    const [first] = convert({ lessons });
    const topic = first.content.topics.find((t) => t.key === 'grammar');
    expect(topic?.content[0]).toMatchObject({
      formula: [
        { role: 'other', zh: 'Chủ' },
        { role: 'other', zh: 'ngữ' },
        { role: 'key', zh: '犇' },
        { role: 'other', zh: 'động' },
        { role: 'other', zh: 'từ' },
        { role: 'key', zh: '骉' },
        { role: 'other', zh: 'tân' },
        { role: 'other', zh: 'ngữ' },
      ],
    });
    grammar[0] = { ...grammar[0], structure: '犇'.repeat(21) };
    expect(issuesOf(() => convert({ lessons }))).toEqual([
      'block_invalid lessons bai=1 grammar content[0].formula[0].zh',
    ]);
  });
});

describe('convertTextbookSeeddata classroom phrases and exercises (M2.13b)', () => {
  const ext = (from: number, to: number) =>
    convertTextbookSeeddata({
      vocab: load('hsk1-ext-vocab.json'),
      lessons: load('hsk1-ext-lessons.json'),
      grade: 1,
      from,
      to,
    });

  it('moves classroom phrases out of words into a valid vocabulary block', () => {
    const [third] = ext(3, 3);
    expect(third.content.words.map((word) => word.hanzi)).toEqual([
      '龘',
      '鱻',
      '毳',
      '淼',
      '焱',
      '垚',
    ]);
    const vocabulary = third.content.topics.find((t) => t.key === 'vocabulary');
    expect(vocabulary?.content).toEqual([
      { type: 'vocabulary_list', value: 'lesson_words' },
      {
        type: 'text',
        value:
          'Câu dùng trong lớp\n龘鱻！ — Dá xiān! — Câu lớp thử một.\n毳淼? — Cuì miǎo? — Câu lớp thử hai.',
      },
    ]);
    expect(
      validateTopicContentBlocks('vocabulary', vocabulary?.content ?? []),
    ).toEqual([]);
    expect(third.content.classroomPhrases).toHaveLength(2);
  });

  it('keeps a lesson that has only classroom phrases', () => {
    const [fourth] = ext(4, 4);
    expect(fourth.content.words).toEqual([]);
    expect(fourth.content.exercises).toEqual([]);
    expect(fourth.content.classroomPhrases.map((p) => p.hanzi)).toEqual([
      '焱垚。',
      '垚，焱',
    ]);
  });

  it('generates exercises from the real words of the grade only', () => {
    const [third] = ext(3, 3);
    expect(third.content.exercises.map((e) => e.sourceKey)[0]).toBe(
      'hsk2-textbook:g1:l03:e01',
    );
    expect(third.content.exercises).toHaveLength(14);
    expect(third.content.exerciseSkips).toEqual({
      mcqMeaning: 0,
      mcqHanzi: 0,
      duplicateWords: 0,
    });
    const text = JSON.stringify(third.content.exercises);
    expect(text).not.toContain('！');
    expect(text).not.toContain('Câu lớp thử');
    for (const e of third.content.exercises) {
      expect(e.topicKey).toBe('vocabulary');
    }
    // Lesson 1 has 2 words: no matching, but mcq draws on the whole grade.
    const [first] = ext(1, 1);
    expect(first.content.exercises.map((e) => e.type)).toEqual([
      'mcq',
      'mcq',
      'mcq',
      'mcq',
    ]);
  });

  it('is byte-identical across two runs', () => {
    const a = ext(1, 4).map((f) => serializeTextbookLesson(f.content));
    const b = ext(1, 4).map((f) => serializeTextbookLesson(f.content));
    expect(a).toEqual(b);
  });

  it('converts the whole grade when `to` is omitted', () => {
    const files = convertTextbookSeeddata({
      vocab: load('hsk1-ext-vocab.json'),
      lessons: load('hsk1-ext-lessons.json'),
      grade: 1,
      from: 1,
    });
    expect(files.map((f) => f.fileName)).toEqual([
      'lesson-01.json',
      'lesson-02.json',
      'lesson-03.json',
      'lesson-04.json',
    ]);
  });
});

describe('seeddata repairs (M2.13b FIX)', () => {
  it('turns breve vowels into third-tone carons, nothing else', () => {
    expect(fixBrevePinyin('nă')).toEqual({ value: 'nǎ', count: 1 });
    expect(fixBrevePinyin('Nĕ Hĭ ŏ ŭ')).toEqual({
      value: 'Ně Hǐ ǒ ǔ',
      count: 4,
    });
    expect(fixBrevePinyin('ĂĔĬŎŬ')).toEqual({ value: 'ǍĚǏǑǓ', count: 5 });
    expect(fixBrevePinyin('nǎ nà na ná nā lǚ ü')).toEqual({
      value: 'nǎ nà na ná nā lǚ ü',
      count: 0,
    });
  });

  const lessonOne = () => {
    const vocab = load('hsk1-ext-vocab.json') as Array<Record<string, unknown>>;
    const lessons = load('hsk1-ext-lessons.json') as Array<
      Record<string, unknown>
    >;
    return { vocab, lessons };
  };

  it('repairs breve pinyin in words, key texts and grammar, and counts it', () => {
    const { vocab, lessons } = lessonOne();
    const words = vocab[0].tu_vung as Array<Record<string, unknown>>;
    words[0] = { ...words[0], pinyin: 'bĕn' };
    const text = (lessons[0].bai_khoa as Array<Record<string, unknown>>)[0];
    const lines = text.content as Array<Record<string, unknown>>;
    lines[0] = { ...lines[0], pinyin: 'Bĕn biăo!' };
    const grammar = lessons[0].ngu_phap as Array<Record<string, unknown>>;
    grammar[0] = { ...grammar[0], pinyin: 'Bĕn' };
    const [first] = convertTextbookSeeddata({
      vocab,
      lessons,
      grade: 1,
      from: 1,
      to: 1,
    });
    expect(first.content.words[0].pinyin).toBe('běn');
    expect(first.content.pinyinFixes).toBe(4);
    expect(serializeTextbookLesson(first.content)).not.toMatch(/[ăĕĭŏŭ]/u);
  });

  it('drops a repeated word of a lesson (first kept) and counts it', () => {
    const { vocab, lessons } = lessonOne();
    const words = vocab[2].tu_vung as Array<Record<string, unknown>>;
    words.push({ ...words[0], id: 99 });
    const [third] = convertTextbookSeeddata({
      vocab,
      lessons,
      grade: 1,
      from: 3,
      to: 3,
    });
    expect(third.content.words.map((w) => w.hanzi)).toEqual([
      '龘',
      '鱻',
      '毳',
      '淼',
      '焱',
      '垚',
    ]);
    expect(third.content.exerciseSkips.duplicateWords).toBe(1);
  });

  it('drops grammar examples without a meaning, never inventing one', () => {
    const { vocab, lessons } = lessonOne();
    const grammar = lessons[0].ngu_phap as Array<Record<string, unknown>>;
    grammar[0] = { ...grammar[0], meaning: '' };
    const [first] = convertTextbookSeeddata({
      vocab,
      lessons,
      grade: 1,
      from: 1,
      to: 1,
    });
    expect(first.content.grammarExamplesSkipped).toBe(1);
    expect(first.content.grammarPointsSkipped).toBe(0);
    const topic = first.content.topics.find((t) => t.key === 'grammar');
    // No example left: the point keeps its title and explanation as text.
    expect(topic?.content).toEqual([
      { type: 'text', value: '犇 + 骉\nGiải thích thử cho mẫu câu.' },
    ]);
    expect(validateTopicContentBlocks('grammar', topic?.content ?? [])).toEqual(
      [],
    );
    expect(JSON.stringify(topic)).not.toContain('犇骉！');

    grammar[0] = { ...grammar[0], meaning: '', explanation: '' };
    const [again] = convertTextbookSeeddata({
      vocab,
      lessons,
      grade: 1,
      from: 1,
      to: 1,
    });
    expect(again.content.grammarPointsSkipped).toBe(1);
    expect(again.content.topics.map((t) => t.key)).toEqual([
      'vocabulary',
      'key_text',
    ]);
  });
});

describe('word cleaning rules (M2.13b FIX-2)', () => {
  const fixtures = () => ({
    vocab: load('hsk1-ext-vocab.json') as Array<Record<string, unknown>>,
    lessons: load('hsk1-ext-lessons.json') as Array<Record<string, unknown>>,
  });
  const lessonThree = (vocab: Array<Record<string, unknown>>) =>
    vocab[2].tu_vung as Array<Record<string, unknown>>;
  const convertThree = (
    vocab: Array<Record<string, unknown>>,
    lessons: Array<Record<string, unknown>>,
  ) =>
    convertTextbookSeeddata({ vocab, lessons, grade: 1, from: 3, to: 3 })[0]
      .content;

  it('strips a trailing (…) note and dedupes the stripped word', () => {
    const { vocab, lessons } = fixtures();
    const words = lessonThree(vocab);
    words.push({ ...words[0], id: 98, han: '龘 (龍)', pinyin: 'dá (lóng)' });
    words.push({
      ...words[1],
      id: 99,
      han: '犇（牛）',
      pinyin: 'bēn',
      vi: 'chạy',
    });
    const third = convertThree(vocab, lessons);
    expect(third.words.map((w) => w.hanzi)).toEqual([
      '龘',
      '鱻',
      '毳',
      '淼',
      '焱',
      '垚',
      '犇',
    ]);
    expect(third.parentheticalStripped).toBe(2);
    expect(third.exerciseSkips.duplicateWords).toBe(1);
  });

  // M2.13f 2b-4 (PO 01/12/2026)
  it('A1 trims spaces around a word hanzi and pinyin', () => {
    const { vocab, lessons } = fixtures();
    const words = lessonThree(vocab);
    words.push({ ...words[0], id: 98, han: '夕 ', pinyin: 'Xī ' });
    const third = convertThree(vocab, lessons);
    const word = third.words.find((w) => w.hanzi.includes('夕'));
    expect(word).toMatchObject({ hanzi: '夕', pinyin: 'Xī' });
  });

  it('A3 drops book-title marks from a word hanzi, keeping a name dot', () => {
    const { vocab, lessons } = fixtures();
    const words = lessonThree(vocab);
    words.push({
      ...words[0],
      id: 98,
      han: '《说文解字》',
      pinyin: 'Shuōwén Jiézì',
    });
    words.push({ ...words[1], id: 99, han: '佩•詹森', pinyin: 'Pèi Zhānsēn' });
    const hanzi = convertThree(vocab, lessons).words.map((w) => w.hanzi);
    expect(hanzi).toContain('说文解字');
    expect(hanzi).toContain('佩•詹森');
    expect(hanzi.some((h) => /[《》]/u.test(h))).toBe(false);
  });

  it('moves a sentence pattern into the classroom block, never a word', () => {
    const { vocab, lessons } = fixtures();
    const words = lessonThree(vocab);
    words.push({
      ...words[0],
      id: 97,
      han: '龘......鱻',
      pinyin: 'dá......xiān',
      vi: 'mẫu câu',
    });
    const third = convertThree(vocab, lessons);
    expect(third.words.map((w) => w.hanzi)).not.toContain('龘......鱻');
    expect(third.patternsMoved).toBe(1);
    const block = third.topics[0].content.find((b) => b.type === 'text');
    expect(block?.value.split('\n')[0]).toBe('Câu và cấu trúc dùng trong lớp');
    expect(block?.value).toContain('龘......鱻 — dá......xiān — mẫu câu');
  });

  it('keeps the old block title and zero counters without patterns', () => {
    const { vocab, lessons } = fixtures();
    const third = convertThree(vocab, lessons);
    const block = third.topics[0].content.find((b) => b.type === 'text');
    expect(block?.value.split('\n')[0]).toBe('Câu dùng trong lớp');
    expect(third.parentheticalStripped).toBe(0);
    expect(third.patternsMoved).toBe(0);
  });
});

describe('grades 3–5 rules (M2.13f)', () => {
  const fixture = () => ({
    vocab: load('hsk1-ext-vocab.json') as Array<Record<string, unknown>>,
    lessons: load('hsk1-ext-lessons.json') as Array<Record<string, unknown>>,
  });
  const run = (vocab: unknown, lessons: unknown, overlay?: unknown) =>
    convertTextbookSeeddata({
      vocab,
      lessons,
      grade: 1,
      from: 1,
      to: 1,
      ...(overlay === undefined ? {} : { overlay }),
    })[0].content;
  const firstText = (lessons: Array<Record<string, unknown>>) =>
    (lessons[0].bai_khoa as Array<Record<string, unknown>>)[0];
  const linesOf = (lessons: Array<Record<string, unknown>>) =>
    firstText(lessons).content as Array<Record<string, unknown>>;

  it('turns dialogue lines without a speaker into paragraphs, in order', () => {
    const { vocab, lessons } = fixture();
    const [a, b] = linesOf(lessons);
    const narration = Object.fromEntries(
      Object.entries(a).filter(([key]) => key !== 'speaker' && key !== 'audio'),
    );
    firstText(lessons).content = [
      { ...narration, type: 'stage_direction' },
      b,
      { ...narration },
    ];
    const file = run(vocab, lessons);
    const topic = file.topics.find((t) => t.key === 'key_text');
    expect(topic?.content).toEqual([
      {
        type: 'text',
        value: `${String(a.text_han)}\n${String(a.pinyin)}\n${String(a.meaning)}`,
      },
      {
        type: 'dialogue',
        lines: [
          {
            speaker: b.speaker,
            hanzi: b.text_han,
            pinyin: b.pinyin,
            vi: b.meaning,
          },
        ],
      },
      {
        type: 'text',
        value: `${String(a.text_han)}\n${String(a.pinyin)}\n${String(a.meaning)}`,
      },
    ]);
    expect(
      validateTopicContentBlocks('key_text', topic?.content ?? []),
    ).toEqual([]);
    expect(file.speakerlessLines).toBe(2);
    // Audio matches the dialogue block: only lines with a speaker.
    expect(file.keyTexts[0]).toMatchObject({
      dialogue: true,
      hanzi: [b.text_han],
      lineAudioRefs: 1,
    });
  });

  it('accepts and counts the grade 5 grammar fields category and case', () => {
    const { vocab, lessons } = fixture();
    const grammar = lessons[0].ngu_phap as Array<Record<string, unknown>>;
    grammar[0] = { ...grammar[0], category: 'x', case: 'y' };
    const file = run(vocab, lessons);
    expect(file.grammarFieldsIgnored).toBe(2);
    expect(JSON.stringify(file)).not.toContain('"category"');
  });

  it('keeps every field of a grammar point without an explanation as text', () => {
    const { vocab, lessons } = fixture();
    const grammar = lessons[0].ngu_phap as Array<Record<string, unknown>>;
    const point: Record<string, unknown> = {
      ...grammar[0],
      explanation: '',
      structure: '犇 + 骉 + 了',
    };
    grammar[0] = point;
    const file = run(vocab, lessons);
    const topic = file.topics.find((t) => t.key === 'grammar');
    expect(topic?.content).toEqual([
      {
        type: 'text',
        value: [
          point.pattern,
          point.structure,
          point.example,
          point.pinyin,
          point.meaning,
        ].join('\n'),
      },
    ]);
    expect(validateTopicContentBlocks('grammar', topic?.content ?? [])).toEqual(
      [],
    );
    expect(file.grammarAsText).toBe(1);
    expect(file.grammarEmptyDropped).toBe(0);
  });

  it('keeps a point whose structure cannot fit 12 formula chips as text', () => {
    const { vocab, lessons } = fixture();
    const grammar = lessons[0].ngu_phap as Array<Record<string, unknown>>;
    const long = Array.from({ length: 13 }, (_, i) => `词${String(i)}`).join(
      '+',
    );
    const point: Record<string, unknown> = { ...grammar[0], structure: long };
    grammar[0] = point;
    const file = run(vocab, lessons);
    const topic = file.topics.find((t) => t.key === 'grammar');
    expect(topic?.content).toEqual([
      {
        type: 'text',
        value: [
          point.pattern,
          long,
          point.explanation,
          point.example,
          point.pinyin,
          point.meaning,
        ]
          .map(String)
          .join('\n'),
      },
    ]);
    expect(validateTopicContentBlocks('grammar', topic?.content ?? [])).toEqual(
      [],
    );
    expect(file.grammarFormulaAsText).toBe(1);
  });

  it('keeps a point whose example exceeds the CMS limits as text', () => {
    const { vocab, lessons } = fixture();
    const grammar = lessons[0].ngu_phap as Array<Record<string, unknown>>;
    const example = '长'.repeat(121);
    const point: Record<string, unknown> = { ...grammar[0], example };
    grammar[0] = point;
    const file = run(vocab, lessons);
    const topic = file.topics.find((t) => t.key === 'grammar');
    expect(topic?.content).toEqual([
      {
        type: 'text',
        value: [
          point.pattern,
          point.structure === point.pattern ? '' : point.structure,
          point.explanation,
          example,
          point.pinyin,
          point.meaning,
        ]
          .map(String)
          .filter((part) => part !== '')
          .join('\n'),
      },
    ]);
    expect(validateTopicContentBlocks('grammar', topic?.content ?? [])).toEqual(
      [],
    );
    expect(file.grammarExampleAsText).toBe(1);
  });

  it('imports a point without an example as text and counts it', () => {
    const { vocab, lessons } = fixture();
    const grammar = lessons[0].ngu_phap as Array<Record<string, unknown>>;
    const point: Record<string, unknown> = {
      ...grammar[0],
      example: '',
      pinyin: '',
    };
    grammar[0] = point;
    const file = run(vocab, lessons);
    const topic = file.topics.find((t) => t.key === 'grammar');
    expect(topic?.content).toEqual([
      {
        type: 'text',
        value: [
          point.pattern,
          point.structure === point.pattern ? '' : point.structure,
          point.explanation,
          point.meaning,
        ]
          .map(String)
          .filter((part) => part !== '')
          .join('\n'),
      },
    ]);
    expect(file.grammarNoExample).toBe(1);
  });

  it('drops a grammar point with no data and counts it', () => {
    const { vocab, lessons } = fixture();
    const grammar = lessons[0].ngu_phap as Array<Record<string, unknown>>;
    grammar[0] = {
      ...grammar[0],
      explanation: '',
      example: '',
      pinyin: '',
      meaning: '',
    };
    const file = run(vocab, lessons);
    expect(file.grammarEmptyDropped).toBe(1);
    expect(file.grammarAsText).toBe(0);
  });

  describe('exercise rows per lesson (PO 30/11: 150)', () => {
    const SYL = [
      'bā',
      'bō',
      'pá',
      'mǎ',
      'fó',
      'dé',
      'tè',
      'nǐ',
      'lù',
      'gē',
      'kě',
      'hē',
      'jī',
      'qí',
      'xǐ',
      'zhū',
      'chū',
      'shū',
      'rè',
      'zì',
      'cí',
      'sī',
    ];
    // Synthetic lesson 1 of n distinct two-hanzi words (≈ 2.2 exercises each).
    const big = (n: number) => {
      const { vocab, lessons } = fixture();
      vocab[0].tu_vung = Array.from({ length: n }, (_, k) => ({
        id: k + 1,
        han:
          String.fromCodePoint(0x4e00 + 7 * k + 3) +
          String.fromCodePoint(0x5e00 + k),
        pinyin: `${SYL[k % SYL.length]} ${SYL[(k * 5 + 3) % SYL.length]}`,
        vi: `nghĩa thử ${String(k)}`,
        pos: 'danh từ',
        audio_file: `t${String(k)}.mp3`,
      }));
      return { vocab, lessons };
    };

    it('keeps a lesson of 101–150 exercises', () => {
      const { vocab, lessons } = big(60);
      const count = run(vocab, lessons).exercises.length;
      expect(count).toBeGreaterThan(100);
      expect(count).toBeLessThanOrEqual(LESSON_EXERCISE_IMPORT_MAX_ROWS);
    });

    it('fails a lesson of more than 150 exercises', () => {
      const { vocab, lessons } = big(70);
      expect(issuesOf(() => run(vocab, lessons))).toContain(
        'exercise_count lessons bai=1 exercises',
      );
    });

    it('is the shared 150-row limit', () => {
      expect(LESSON_EXERCISE_IMPORT_MAX_ROWS).toBe(150);
    });
  });

  describe('overlay', () => {
    const sha = (value: unknown) =>
      createHash('sha256').update(String(value)).digest('hex');
    const overlay = (lines: unknown[]) => ({
      format: 'textbook-overlay',
      formatVersion: 1,
      grade: 1,
      lines,
    });

    describe('vocabFixes (PO 30/11: 丟 → 丢)', () => {
      const withFixes = (fixes: unknown[]) => ({
        ...overlay([]),
        vocabFixes: fixes,
      });
      const firstWord = (vocab: Array<Record<string, unknown>>) =>
        (vocab[0].tu_vung as Array<Record<string, unknown>>)[0];

      it('replaces the hanzi of one vocabulary word when the source still matches', () => {
        const { vocab, lessons } = fixture();
        const from = String(firstWord(vocab).han);
        const file = run(
          vocab,
          lessons,
          withFixes([
            {
              bai: 1,
              word: 0,
              from,
              to: '鑫',
              note: 'PO 30/11: chữ phồn thể.',
            },
          ]),
        );
        expect(file.words.map((w) => w.hanzi)).toContain('鑫');
        expect(file.words.map((w) => w.hanzi)).not.toContain(from);
        expect(file.overlayVocabFixed).toBe(1);
      });

      it('B replaces hanzi and pinyin when both sources still match', () => {
        const { vocab, lessons } = fixture();
        const word = firstWord(vocab);
        const file = run(
          vocab,
          lessons,
          withFixes([
            {
              bai: 1,
              word: 0,
              from: String(word.han),
              to: '躲藏',
              pinyinFrom: String(word.pinyin),
              pinyinTo: 'duǒcáng',
              note: 'PO 01/12: bỏ ngoặc theo giáo trình.',
            },
          ]),
        );
        expect(file.words.find((w) => w.hanzi === '躲藏')?.pinyin).toBe(
          'duǒcáng',
        );
        expect(file.overlayVocabFixed).toBe(1);
      });

      it('corrects a misread meaning and leaves out the audio of a misread word (Q497)', () => {
        const { vocab, lessons } = fixture();
        const word = firstWord(vocab);
        const file = run(
          vocab,
          lessons,
          withFixes([
            {
              bai: 1,
              word: 0,
              from: String(word.han),
              to: '免疫',
              meaningFrom: String(word.vi),
              meaningTo: 'miễn dịch',
              dropAudio: true,
              note: 'Đọc nhầm chữ; audio đọc chữ cũ.',
            },
          ]),
        );
        expect(file.words.find((w) => w.hanzi === '免疫')).toMatchObject({
          meaningVi: 'miễn dịch',
          audioRef: null,
        });
        expect(file.words.filter((w) => w.audioRef === null)).toHaveLength(1);
      });

      it.each<[string, Record<string, unknown>, string]>([
        [
          'a source meaning that changed',
          { meaningFrom: 'khác', meaningTo: 'miễn dịch' },
          'overlay_hash_mismatch overlay.vocabFixes[0]',
        ],
        [
          'a meaning target without its source',
          { meaningTo: 'miễn dịch' },
          'overlay_invalid overlay.vocabFixes[0]',
        ],
        [
          'a dropAudio that is not true',
          { dropAudio: 'yes' },
          'overlay_invalid overlay.vocabFixes[0]',
        ],
        [
          'a source pinyin that changed',
          { pinyinFrom: 'yǎinbiàn', pinyinTo: 'yǎnbiàn' },
          'overlay_hash_mismatch overlay.vocabFixes[0]',
        ],
        [
          'a pinyin target without its source',
          { pinyinTo: 'yǎnbiàn' },
          'overlay_invalid overlay.vocabFixes[0]',
        ],
        [
          'an empty pinyin target',
          { pinyinFrom: 'x', pinyinTo: ' ' },
          'overlay_invalid overlay.vocabFixes[0]',
        ],
      ])('B refuses %s', (_label, change, issue) => {
        const { vocab, lessons } = fixture();
        const entry = {
          bai: 1,
          word: 0,
          from: String(firstWord(vocab).han),
          to: '鑫',
          note: 'PO.',
          ...change,
        };
        expect(
          issuesOf(() => run(vocab, lessons, withFixes([entry]))),
        ).toContain(issue);
      });

      it.each<[string, Record<string, unknown>, string]>([
        [
          'a source hanzi that changed',
          { from: '丟' },
          'overlay_hash_mismatch overlay.vocabFixes[0]',
        ],
        [
          'a missing word',
          { word: 99 },
          'overlay_target_missing overlay.vocabFixes[0]',
        ],
        ['no note', { note: ' ' }, 'overlay_invalid overlay.vocabFixes[0]'],
        [
          'a non-hanzi target',
          { to: 'diu' },
          'overlay_invalid overlay.vocabFixes[0]',
        ],
      ])('refuses %s', (_label, change, issue) => {
        const { vocab, lessons } = fixture();
        const entry = {
          bai: 1,
          word: 0,
          from: String(firstWord(vocab).han),
          to: '鑫',
          note: 'PO.',
          ...change,
        };
        expect(
          issuesOf(() => run(vocab, lessons, withFixes([entry]))),
        ).toContain(issue);
      });
    });

    describe('keyTextAudioFixes (PO 02/12/2026 Q367)', () => {
      const SHA = 'a'.repeat(64);
      const fix = (change: Record<string, unknown> = {}) => ({
        bai: 1,
        text: 0,
        from: 'audio/Bai01_BaiKhoa1.mp3',
        to: 'audio/Bai01_BaiKhoa1.reencoded.mp3',
        sha256: SHA,
        note: 'PO 02/12/2026 Q367',
        ...change,
      });
      const withAudioFixes = (fixes: unknown[]) => ({
        ...overlay([]),
        keyTextAudioFixes: fixes,
      });
      const withSourceAudio = (lessons: Array<Record<string, unknown>>) => {
        firstText(lessons).audio_file = 'audio/Bai01_BaiKhoa1.mp3';
        return lessons;
      };

      it('points the key text at the replacement file and keeps its sha256', () => {
        const { vocab, lessons } = fixture();
        const file = run(
          vocab,
          withSourceAudio(lessons),
          withAudioFixes([fix()]),
        );
        expect(file.keyTexts[0]).toMatchObject({
          audioRef: 'audio/Bai01_BaiKhoa1.reencoded.mp3',
          audioSha256: SHA,
        });
      });

      it('accepts a file name that only starts with two dots', () => {
        const { vocab, lessons } = fixture();
        const file = run(
          vocab,
          withSourceAudio(lessons),
          withAudioFixes([fix({ to: '..Bai01.reencoded.mp3' })]),
        );
        expect(file.keyTexts[0].audioRef).toBe('..Bai01.reencoded.mp3');
      });

      it('refuses a target that leaves its base dir', () => {
        const { vocab, lessons } = fixture();
        expect(
          issuesOf(() =>
            run(
              vocab,
              withSourceAudio(lessons),
              withAudioFixes([fix({ to: 'audio/../../x.mp3' })]),
            ),
          ),
        ).toContain('overlay_invalid overlay.keyTextAudioFixes[0]');
      });

      it('keeps the source audioRef and adds no sha256 without an overlay', () => {
        const { vocab, lessons } = fixture();
        const file = run(vocab, withSourceAudio(lessons));
        expect(file.keyTexts[0].audioRef).toBe('audio/Bai01_BaiKhoa1.mp3');
        expect(file.keyTexts[0]).not.toHaveProperty('audioSha256');
      });

      it.each<[string, Record<string, unknown>, string]>([
        [
          'a source audioRef that changed',
          { from: 'audio/Bai01_BaiKhoa2.mp3' },
          'overlay_hash_mismatch overlay.keyTextAudioFixes[0]',
        ],
        [
          'a missing text',
          { text: 9 },
          'overlay_target_missing overlay.keyTextAudioFixes[0]',
        ],
        [
          'an invalid sha256',
          { sha256: 'abc' },
          'overlay_invalid overlay.keyTextAudioFixes[0]',
        ],
        [
          'an absolute target',
          { to: '/etc/passwd.mp3' },
          'overlay_invalid overlay.keyTextAudioFixes[0]',
        ],
        [
          'no note',
          { note: ' ' },
          'overlay_invalid overlay.keyTextAudioFixes[0]',
        ],
        [
          'an unknown field',
          { extra: 1 },
          'overlay_invalid overlay.keyTextAudioFixes[0]',
        ],
      ])('refuses %s', (_label, change, issue) => {
        const { vocab, lessons } = fixture();
        expect(
          issuesOf(() =>
            run(vocab, withSourceAudio(lessons), withAudioFixes([fix(change)])),
          ),
        ).toContain(issue);
      });
    });

    it('fills only empty meaning and pinyin, and counts it', () => {
      const { vocab, lessons } = fixture();
      const [a] = linesOf(lessons);
      linesOf(lessons)[0] = { ...a, meaning: '', pinyin: '' };
      const file = run(
        vocab,
        lessons,
        overlay([
          {
            bai: 1,
            text: 0,
            line: 0,
            hanziSha256: sha(a.text_han),
            meaning: 'Nghĩa phủ.',
            pinyin: 'Bēn phủ.',
          },
        ]),
      );
      const topic = file.topics.find((t) => t.key === 'key_text');
      expect(JSON.stringify(topic)).toContain('Nghĩa phủ.');
      expect(JSON.stringify(topic)).toContain('Bēn phủ.');
      expect(file.overlayFilled).toBe(2);
    });

    it('refuses an entry whose hanzi hash no longer matches', () => {
      const { vocab, lessons } = fixture();
      const [a] = linesOf(lessons);
      linesOf(lessons)[0] = { ...a, meaning: '' };
      expect(
        issuesOf(() =>
          run(
            vocab,
            lessons,
            overlay([
              {
                bai: 1,
                text: 0,
                line: 0,
                hanziSha256: sha('khác'),
                meaning: 'x',
              },
            ]),
          ),
        ),
      ).toContain('overlay_hash_mismatch overlay.lines[0]');
    });

    it('refuses to overwrite a field that already has a value', () => {
      const { vocab, lessons } = fixture();
      const [a] = linesOf(lessons);
      expect(
        issuesOf(() =>
          run(
            vocab,
            lessons,
            overlay([
              {
                bai: 1,
                text: 0,
                line: 0,
                hanziSha256: sha(a.text_han),
                meaning: 'x',
              },
            ]),
          ),
        ),
      ).toContain('overlay_overwrite overlay.lines[0].meaning');
    });

    it('refuses an entry that points at no line, or the wrong grade', () => {
      const { vocab, lessons } = fixture();
      expect(
        issuesOf(() =>
          run(
            vocab,
            lessons,
            overlay([
              { bai: 1, text: 0, line: 9, hanziSha256: sha('x'), meaning: 'x' },
            ]),
          ),
        ),
      ).toContain('overlay_target_missing overlay.lines[0]');
      expect(
        issuesOf(() => run(vocab, lessons, { ...overlay([]), grade: 2 })),
      ).toContain('overlay_invalid overlay.grade');
    });
  });
});
