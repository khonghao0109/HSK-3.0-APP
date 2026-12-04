import type { WordDetail } from '../api/dictionary-contract';
import type { LessonWord } from '../api/lesson-content-contract';
import { allVietnamese, displayPinyin, firstVietnamese, numberedToToneMarks } from '../learn/pinyin';
import { arrangedRight, type DrillStep, sentenceChips, unitDrills } from '../learn/vocabulary-drills';
import { answerMark, quizScore, toUnitWord, type UnitWord, unitSteps } from '../learn/vocabulary-unit';

// Expected values are the literals of the web specs (dictionary-contract.spec.ts).
describe('dictionary display rules (web parity)', () => {
  it('shows the first non-empty Vietnamese meaning (Q70)', () => {
    expect(firstVietnamese([{ vi: null }, { vi: '  ' }, { vi: 'nghiên cứu' }, { vi: 'học' }])).toBe('nghiên cứu');
    expect(firstVietnamese([{ vi: null }])).toBeNull();
  });

  it('joins every Vietnamese meaning with "; " (Q70)', () => {
    expect(allVietnamese([{ vi: 'học tập' }, { vi: null }, { vi: 'nghiên cứu' }])).toBe('học tập; nghiên cứu');
    expect(allVietnamese([])).toBeNull();
  });

  it('prefers the tone-marked pinyin', () => {
    expect(displayPinyin({ pinyin: 'xue2', pinyinTone: 'xué' })).toBe('xué');
    expect(displayPinyin({ pinyin: 'xue2', pinyinTone: null })).toBe('xué');
    expect(displayPinyin({ pinyin: 'xie4', pinyinTone: 'xie4 xie5' })).toBe('xièxie');
  });

  it.each([
    ['wo3 men5', 'wǒmen'],
    ['Zhong1 guo2', 'Zhōngguó'],
    ['ming2 zi5', 'míngzi'],
    ['Xi1 an1', "Xī'ān"],
    ['tian1 an1 men2', "tiān'ānmén"],
    ['yi1 hui4 r5', 'yīhuìr'],
    ['Li3 Bai2', 'Lǐ Bái'],
    ['wǒ men', 'wǒmen'],
    ['xue2', 'xué'],
    ['ka3 la1 O K', 'kǎ lā O K'],
    ['A A zhi4', 'A A zhì'],
    ['yi1 , er4', 'yī , èr'],
    ['xue2 sheng5 yun4 dong4', 'xuésheng yùndòng'],
    ['ce4 shi4 ci2 dian3', 'cèshì cídiǎn'],
    ['ce4 shi4 fu4 xi2 er4', 'cè shì fù xí èr'],
    ['cèshì cídiǎn', 'cèshì cídiǎn'],
    ['cèshì fùxí yī', 'cèshì fùxí yī'],
  ])('writes the syllables of one word together: %s -> %s (GB/T 16159-2012)', (input, output) => {
    expect(displayPinyin({ pinyin: input, pinyinTone: null })).toBe(output);
  });

  it.each([
    ['xie4 xie5', 'xiè xie'],
    ['lv4', 'lǜ'],
    ['nu:3', 'nǚ'],
    ['hao3', 'hǎo'],
    ['er2', 'ér'],
    ['zhuang4', 'zhuàng'],
    ['liu2', 'liú'],
    ['gui4', 'guì'],
    ['Ni3', 'Nǐ'],
    ['zou3', 'zǒu'],
    ['ma0', 'ma'],
    ['', ''],
    ['cèxué', 'cèxué'],
    ['xiè xie', 'xiè xie'],
  ])('turns numbered pinyin into tone marks: %s -> %s', (input, output) => {
    expect(numberedToToneMarks(input)).toBe(output);
    expect(numberedToToneMarks(output)).toBe(output);
  });
});

const lessonWord: LessonWord = {
  id: 9,
  topicId: 11,
  hanzi: '学习',
  pinyin: 'xue2 xi2',
  pinyinTone: 'xué xí',
  meanings: [{ vi: 'học tập' }, { vi: null }, { vi: 'học' }],
  image: { id: 3, altText: 'Sách' },
  audio: { mediaId: 5 },
};
const detail: WordDetail = {
  example: '我每天都学习中文。',
  meanings: [
    { vi: null, partOfSpeech: 'noun' },
    { vi: 'học tập', partOfSpeech: ' động từ ' },
  ],
  examples: [{ hanzi: '我在学习中文。', pinyin: 'Wǒ zài xuéxí Zhōngwén.', vi: ' Tôi đang học tiếng Trung. ' }],
};

describe('toUnitWord (web vocabulary-unit-view.tsx unitWord)', () => {
  it('maps the lesson word and its dictionary detail', () => {
    expect(toUnitWord(lessonWord, detail)).toEqual({
      id: 9,
      hanzi: '学习',
      pinyin: 'xuéxí',
      meaning: 'học tập; học',
      firstMeaning: 'học tập',
      partOfSpeech: 'động từ',
      image: { id: 3, altText: 'Sách' },
      audio: { mediaId: 5 },
      example: { hanzi: '我在学习中文。', pinyin: 'Wǒ zài xuéxí Zhōngwén.', vi: 'Tôi đang học tiếng Trung.' },
    });
  });

  it('falls back to the old single example only when the API has no examples (Q311)', () => {
    expect(toUnitWord(lessonWord, { ...detail, examples: [] }).example).toEqual({ hanzi: '我每天都学习中文。', pinyin: null, vi: null });
    expect(toUnitWord(lessonWord, { ...detail, examples: [], example: null }).example).toBeNull();
  });

  it('keeps a word whose detail failed, with no example and no part of speech', () => {
    expect(toUnitWord({ ...lessonWord, meanings: [{ vi: null }], image: null, audio: null }, null)).toEqual({
      id: 9,
      hanzi: '学习',
      pinyin: 'xuéxí',
      meaning: null,
      firstMeaning: null,
      partOfSpeech: null,
      image: null,
      audio: null,
      example: null,
    });
  });
});

// Words, cases and expected values of the web vocabulary-unit.spec.ts.
const word = (id: number, meaning: string | null, example: UnitWord['example'] = null): UnitWord => ({
  id,
  hanzi: `字${id}`,
  pinyin: `zi${id}`,
  meaning,
  firstMeaning: meaning?.split('; ')[0] ?? null,
  partOfSpeech: null,
  image: null,
  audio: null,
  example,
});
const example = { hanzi: '我家有四口人。', pinyin: 'wǒ jiā yǒu sì kǒu rén.', vi: 'Nhà tôi có bốn người.' };

describe('unitSteps (N3, N4)', () => {
  it('gives each word a card, its example when it has one, then a meaning quiz', () => {
    const unit = [word(1, 'nhà', example), word(2, 'có')];
    const pool = [...unit, word(3, 'mấy')];
    expect(unitSteps(unit, pool).map((step) => [step.kind, step.word])).toEqual([
      ['card', 0],
      ['example', 0],
      ['quiz', 0],
      ['card', 1],
      ['quiz', 1],
    ]);
  });

  it('builds three options: the meaning and two other lesson meanings, in a fixed order', () => {
    const unit = [word(1, 'nhà'), word(2, 'có')];
    const pool = [...unit, word(3, 'mấy'), word(4, 'miệng')];
    expect(unitSteps(unit, pool).filter((step) => step.kind === 'quiz')).toEqual([
      { kind: 'quiz', word: 0, options: ['có', 'nhà', 'mấy'], answer: 1 },
      { kind: 'quiz', word: 1, options: ['mấy', 'miệng', 'có'], answer: 2 },
    ]);
  });

  it('never offers a duplicate or empty meaning as a distractor', () => {
    const unit = [word(1, 'nhà')];
    const pool = [...unit, word(2, 'nhà'), word(3, null), word(4, 'có'), word(5, 'có'), word(6, 'mấy')];
    const [quiz] = unitSteps(unit, pool).filter((step) => step.kind === 'quiz');
    expect(quiz).toMatchObject({ options: ['có', 'nhà', 'mấy'], answer: 1 });
  });

  it('skips the quiz of a word without a Vietnamese meaning or without any distractor', () => {
    expect(unitSteps([word(1, null)], [word(1, null), word(2, 'có')]).map((step) => step.kind)).toEqual(['card']);
    expect(unitSteps([word(1, 'nhà')], [word(1, 'nhà')]).map((step) => step.kind)).toEqual(['card']);
  });
});

describe('answerMark and quizScore', () => {
  it('marks a right answer, and counts the wrong ones (mẫu "Sai 1 lần")', () => {
    expect(answerMark(0)).toEqual({ right: true, text: 'Đúng' });
    expect(answerMark(1)).toEqual({ right: false, text: 'Sai 1 lần' });
    expect(answerMark(2)).toEqual({ right: false, text: 'Sai 2 lần' });
    expect(answerMark(undefined)).toBeNull();
  });

  it('scores the quizzes answered without a mistake, rounded; null without quizzes', () => {
    const unit = [word(1, 'nhà'), word(2, 'có'), word(3, 'mấy')];
    const steps = unitSteps(unit, unit);
    expect(quizScore(steps, { 0: 0, 1: 0, 2: 1 })).toBe(67);
    // An unanswered quiz is not a right one.
    expect(quizScore(steps, { 0: 0 })).toBe(33);
    expect(quizScore(unitSteps([word(1, null)], unit), {})).toBeNull();
  });
});

// Words and examples of the web vocabulary-drills.spec.ts (backend/content/hsk1 bài 01).
const lessonUnitWord = (id: number, hanzi: string, pinyin: string, meaning: string, partOfSpeech: string | null, wordExample: UnitWord['example'] = null): UnitWord => ({
  ...word(id, meaning, wordExample),
  hanzi,
  pinyin,
  partOfSpeech,
});
const wo = lessonUnitWord(1, '我', 'wǒ', 'tôi, mình', 'đại từ', { hanzi: '我是学生。', pinyin: 'Wǒ shì xuéshēng.', vi: 'Tôi là học sinh.' });
const shi = lessonUnitWord(2, '是', 'shì', 'là', 'động từ', { hanzi: '他是我的老师。', pinyin: 'Tā shì wǒ de lǎoshī.', vi: 'Anh ấy là thầy giáo của tôi.' });
const ta = lessonUnitWord(3, '他', 'tā', 'anh ấy, ông ấy, nó (nam)', 'đại từ', { hanzi: '我们都是学生。', pinyin: 'Wǒmen dōu shì xuéshēng.', vi: 'Chúng tôi đều là học sinh.' });
const ni = lessonUnitWord(4, '你', 'nǐ', 'bạn', 'đại từ');
const women = lessonUnitWord(5, '我们', 'wǒmen', 'chúng tôi', 'đại từ');
const laoshi = lessonUnitWord(6, '老师', 'lǎoshī', 'thầy giáo, cô giáo', 'danh từ');
const drillUnit = [wo, shi, ta, ni, women];
const drillPool = [...drillUnit, laoshi];

const kinds = (drills: DrillStep[]) => drills.map((drill) => drill.kind);
const find = <K extends DrillStep['kind']>(drills: DrillStep[], kind: K) => drills.find((drill): drill is Extract<DrillStep, { kind: K }> => drill.kind === kind);
const lesson = (...hanzi: string[]) => hanzi.map((item) => ({ hanzi: item, pinyin: '' }));

describe('sentenceChips (Pha G2c)', () => {
  it('splits by the longest lesson word, keeps each chip on whole pinyin words', () => {
    expect(sentenceChips('他是我的老师。', 'Tā shì wǒ de lǎoshī.', lesson('他', '是', '我', '老师'))).toEqual([
      { hanzi: '他', pinyin: 'tā' },
      { hanzi: '是', pinyin: 'shì' },
      { hanzi: '我', pinyin: 'wǒ' },
      { hanzi: '的', pinyin: 'de' },
      { hanzi: '老师', pinyin: 'lǎoshī' },
    ]);
  });

  it('never cuts a pinyin word: characters outside the lesson stay together', () => {
    expect(sentenceChips('我是学生。', 'Wǒ shì xuéshēng.', lesson('我', '是'))).toEqual([
      { hanzi: '我', pinyin: 'wǒ' },
      { hanzi: '是', pinyin: 'shì' },
      { hanzi: '学生', pinyin: 'xuéshēng' },
    ]);
  });

  it('keeps a lesson word that spans two pinyin words as one chip', () => {
    expect(sentenceChips('不客气，再见。', 'Bú kèqi, zàijiàn.', lesson('不客气'))).toEqual([
      { hanzi: '不客气', pinyin: 'bú kèqi' },
      { hanzi: '再见', pinyin: 'zàijiàn' },
    ]);
  });

  it('keeps the capital of a proper name that starts the sentence', () => {
    expect(sentenceChips('北京很大。', 'Běijīng hěn dà.', [{ hanzi: '北京', pinyin: 'Běijīng' }])?.[0]).toEqual({ hanzi: '北京', pinyin: 'Běijīng' });
  });

  it('gives null when the pinyin does not match the characters', () => {
    expect(sentenceChips('我有一点儿。', 'Wǒ yǒu yìdiǎnr.', lesson())).toBeNull();
    expect(sentenceChips('我是学生。', null, lesson())).toBeNull();
  });
});

describe('arrangedRight', () => {
  const chips = [
    { hanzi: '你', pinyin: 'nǐ' },
    { hanzi: '是', pinyin: 'shì' },
    { hanzi: '你', pinyin: 'nǐ' },
  ];

  it('is true for the sentence order, false otherwise', () => {
    expect(arrangedRight(chips, [0, 1, 2])).toBe(true);
    expect(arrangedRight(chips, [1, 0, 2])).toBe(false);
    expect(arrangedRight(chips, [0, 1])).toBe(false);
  });

  it('accepts identical chips in either place', () => {
    expect(arrangedRight(chips, [2, 1, 0])).toBe(true);
  });
});

describe('unitDrills (Pha G2c)', () => {
  it('ends the unit with matching, fill, arrange, then listen', () => {
    expect(kinds(unitDrills(drillUnit, drillPool))).toEqual(['match', 'fill', 'arrange', 'listen']);
  });

  it('gives the same drills for the same unit, without Math.random', () => {
    const random = jest.spyOn(Math, 'random');
    expect(unitDrills(drillUnit, drillPool)).toEqual(unitDrills(drillUnit, drillPool));
    expect(random).not.toHaveBeenCalled();
    random.mockRestore();
  });

  it('matches up to five words with their meanings, in the web shuffle order (seed 15)', () => {
    const match = find(unitDrills(drillUnit, drillPool), 'match');
    expect(match?.pairs).toEqual([
      { id: '1', left: '我', leftReading: 'wǒ', right: 'tôi, mình' },
      { id: '2', left: '是', leftReading: 'shì', right: 'là' },
      { id: '3', left: '他', leftReading: 'tā', right: 'anh ấy, ông ấy, nó (nam)' },
      { id: '4', left: '你', leftReading: 'nǐ', right: 'bạn' },
      { id: '5', left: '我们', leftReading: 'wǒmen', right: 'chúng tôi' },
    ]);
    expect(match?.rightOrder).toEqual(['4', '3', '1', '5', '2']);
  });

  it('has no matching under three meanings', () => {
    expect(kinds(unitDrills([wo, shi], drillPool))).not.toContain('match');
  });

  it('fills a blank with three distractors of another part of speech (Q-G3)', () => {
    // 我 has only two words of another part of speech, so 是 is the first usable example.
    expect(find(unitDrills(drillUnit, drillPool), 'fill')).toEqual({
      kind: 'fill',
      sentence: '他是我的老师。',
      before: '他',
      after: '我的老师。',
      vi: 'Anh ấy là thầy giáo của tôi.',
      options: [
        { hanzi: '我', pinyin: 'wǒ' },
        { hanzi: '他', pinyin: 'tā' },
        { hanzi: '是', pinyin: 'shì' },
        { hanzi: '你', pinyin: 'nǐ' },
      ],
      answer: 2,
    });
  });

  it('drops the fill drill when only words of the same part of speech remain', () => {
    const nouns = [
      lessonUnitWord(11, '学生', 'xuéshēng', 'học sinh', 'danh từ', { hanzi: '我是学生。', pinyin: 'Wǒ shì xuéshēng.', vi: 'Tôi là học sinh.' }),
      lessonUnitWord(12, '老师', 'lǎoshī', 'thầy giáo', 'danh từ'),
      lessonUnitWord(13, '医生', 'yīshēng', 'bác sĩ', 'danh từ'),
      lessonUnitWord(14, '名字', 'míngzi', 'tên', 'danh từ'),
    ];
    expect(kinds(unitDrills(nouns, nouns))).not.toContain('fill');
  });

  it('arranges a sentence the fill drill did not show, with the web bank order', () => {
    expect(find(unitDrills(drillUnit, drillPool), 'arrange')).toEqual({
      kind: 'arrange',
      vi: 'Tôi là học sinh.',
      sentence: '我是学生。',
      pinyin: 'Wǒ shì xuéshēng.',
      chips: [
        { hanzi: '我', pinyin: 'wǒ' },
        { hanzi: '是', pinyin: 'shì' },
        { hanzi: '学生', pinyin: 'xuéshēng' },
      ],
      bank: [0, 2, 1],
    });
  });

  it('still counts a sentence without Vietnamese (the web listen candidate) in the bank seed', () => {
    const silent = { ...wo, example: { hanzi: '我是学生。', pinyin: 'Wǒ shì xuéshēng.', vi: null } };
    const arrange = find(unitDrills([silent, shi, ta, ni, women], drillPool), 'arrange');
    expect(arrange?.sentence).toBe('我们都是学生。');
    expect(arrange?.bank).toEqual([1, 0, 3, 2]);
  });

  it('listens to a sentence neither the arrange nor the fill drill showed, even one without a meaning', () => {
    const silent = { ...wo, example: { hanzi: '我是学生。', pinyin: 'Wǒ shì xuéshēng.', vi: null } };
    const listen = find(unitDrills([silent, shi, ta, ni, women], drillPool), 'listen');
    expect([listen?.sentence, listen?.vi]).toEqual(['我是学生。', null]);
  });

  it('drops arrange and listen without a usable example', () => {
    const bare = [ni, women, laoshi].map((item) => ({ ...item, example: null }));
    expect(kinds(unitDrills(bare, bare))).toEqual(['match']);
  });
});
