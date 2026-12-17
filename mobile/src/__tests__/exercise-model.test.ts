import { parseAttempt } from '../api/attempt-contract';
import { parseLessonActivity } from '../api/lesson-content-contract';
import {
  addMove,
  buildAnswer,
  correctAnswerText,
  firstPendingIndex,
  matchingRightOrder,
  matchingRows,
  orderExercises,
  splitBlank,
  topicToClose,
  type PlayerExercise,
} from '../learn/exercise-model';

const meta = { requestId: 'r', timestamp: '2026-12-03T00:00:00.000Z' };
const options = [{ id: 'a', text: '一' }, { id: 'b', text: '二' }];
const raw = (id: number, orderIndex: number, type: string, content: unknown = {}, extra: object = {}) => ({
  id,
  topicId: null,
  type,
  prompt: `Câu ${id}`,
  content,
  orderIndex,
  media: null,
  latestAttempt: null,
  ...extra,
});
const activity = (topics: unknown[], standalone: unknown[]) =>
  parseLessonActivity({
    success: true,
    meta,
    data: {
      state: 'current',
      lesson: { id: 7, title: 'Gia đình', description: null },
      level: null,
      position: 1,
      progress: { status: 'learning', completionPercent: 0 },
      topics,
      standaloneExercises: standalone,
    },
  });
const topic = (id: number, orderIndex: number, exercises: unknown[]) => ({
  id,
  title: 't',
  subtitle: null,
  type: 'vocabulary',
  orderIndex,
  content: [],
  progress: { status: 'not_started', completionPercent: 0 },
  exercises,
});

describe('the exercises of a lesson, as the player sees them', () => {
  it('orders topic exercises by topic then exercise orderIndex, then standalone ones', () => {
    const data = activity(
      [topic(2, 2, [raw(21, 1, 'fill_blank')]), topic(1, 1, [raw(12, 2, 'fill_blank'), raw(11, 1, 'fill_blank')])],
      [raw(31, 1, 'fill_blank')],
    );
    const list = orderExercises(data.topics, data.standaloneExercises);
    expect(list.map((e) => [e.id, e.topicId])).toEqual([[11, 1], [12, 1], [21, 2], [31, null]]);
  });

  it('reads the five types the web renders; listening without audio or an unknown shape is unsupported', () => {
    const pairs = [1, 2, 3].map((n) => ({ id: `p${n}`, left: `l${n}`, right: `r${n}` }));
    const audio = { id: 9, url: '/x', type: 'audio', mimeType: 'audio/wav', duration: 3 };
    const list = orderExercises(
      [],
      activity([], [
        raw(1, 1, 'mcq', { options }),
        raw(2, 2, 'listening_choice', { options }, { media: audio }),
        raw(3, 3, 'fill_blank'),
        raw(4, 4, 'arrange_sentence', { tokens: options }),
        raw(5, 5, 'matching', { pairs }),
        raw(6, 6, 'listening_choice', { options }),
        raw(7, 7, 'mcq', { options: [options[0]] }),
        raw(8, 8, 'essay'),
      ]).standaloneExercises,
    );
    expect(list.map((e) => e.kind)).toEqual(['mcq', 'listening', 'fill_blank', 'arrange_sentence', 'matching', 'unsupported', 'unsupported', 'unsupported']);
  });

  it('keeps no answer, explanation or past attempt before the learner submits', () => {
    const secret = 'ĐÁP-ÁN-BÍ-MẬT';
    const data = activity(
      [],
      [
        raw(
          1,
          1,
          'mcq',
          { options: options.map((o) => ({ ...o, isCorrect: o.id === 'b', explanation: secret })), correctOptionId: 'b', answer: secret },
          {
            answer: { optionId: 'b' },
            explanation: secret,
            latestAttempt: { attemptId: 1, isCorrect: false, explanation: secret, correctAnswer: { optionId: 'b' } },
          },
        ),
        raw(2, 2, 'fill_blank', { acceptedTexts: [secret] }, { answer: { acceptedTexts: [secret] } }),
      ],
    );
    const view = JSON.stringify(orderExercises(data.topics, data.standaloneExercises));
    expect(view).not.toContain(secret);
    for (const key of ['isCorrect', 'correctOptionId', 'correctAnswer', 'acceptedTexts', 'explanation', 'latestAttempt', '"answer"']) {
      expect(view).not.toContain(key);
    }
  });

  it('starts at the first exercise without an attempt', () => {
    const data = activity([], [raw(1, 1, 'fill_blank', {}, { latestAttempt: { attemptId: 1 } }), raw(2, 2, 'fill_blank')]);
    expect(firstPendingIndex(orderExercises([], data.standaloneExercises))).toBe(1);
  });

  it('closes a topic after its last exercise only when all of them have an attempt (Q58)', () => {
    const data = activity([topic(1, 1, [raw(11, 1, 'fill_blank'), raw(12, 2, 'fill_blank')])], [raw(31, 1, 'fill_blank')]);
    const list = orderExercises(data.topics, data.standaloneExercises);
    expect(topicToClose(list, 0, new Set([11, 12]))).toBeNull();
    expect(topicToClose(list, 1, new Set([12]))).toBeNull();
    expect(topicToClose(list, 1, new Set([11, 12]))).toBe(1);
    expect(topicToClose(list, 2, new Set([11, 12, 31]))).toBeNull();
  });
});

const exercise = (kind: 'mcq' | 'arrange_sentence' | 'fill_blank'): PlayerExercise =>
  kind === 'mcq'
    ? { id: 1, topicId: null, prompt: 'p', answered: false, kind, options }
    : kind === 'arrange_sentence'
      ? { id: 1, topicId: null, prompt: 'p', answered: false, kind, tokens: [{ id: 't1', text: '我' }, { id: 't2', text: '好' }] }
      : { id: 1, topicId: null, prompt: 'p', answered: false, kind };
const input = { optionId: null, tokenIds: [] as string[], text: '', moves: [] };

describe('the answer sent for each type (A.7)', () => {
  it('sends the chosen option, every token in order, or the trimmed text; incomplete input sends nothing', () => {
    expect(buildAnswer(exercise('mcq'), { ...input, optionId: 'b' })).toEqual({ optionId: 'b' });
    expect(buildAnswer(exercise('mcq'), input)).toBeNull();
    expect(buildAnswer(exercise('arrange_sentence'), { ...input, tokenIds: ['t2'] })).toBeNull();
    expect(buildAnswer(exercise('arrange_sentence'), { ...input, tokenIds: ['t2', 't1'] })).toEqual({ tokenIds: ['t2', 't1'] });
    expect(buildAnswer(exercise('fill_blank'), { ...input, text: '  ' })).toBeNull();
    expect(buildAnswer(exercise('fill_blank'), { ...input, text: ' 你 ' })).toEqual({ text: '你' });
  });
});

describe('matching (web lesson-player-model.spec.ts)', () => {
  const left = ['p1', 'p2', 'p3', 'p4'];
  const start = ['p3', 'p1', 'p4', 'p2'];
  const move = (leftId: string, rightId = leftId) => ({ leftId, rightId });

  it('shuffles the meaning column the same way each time, never in the left order', () => {
    for (let seed = 0; seed < 40; seed += 1) {
      const order = matchingRightOrder(left, seed);
      expect([...order].sort()).toEqual(left);
      expect(order).not.toEqual(left);
      expect(matchingRightOrder(left, seed)).toEqual(order);
    }
  });

  it('moves a matched meaning onto the row of its word; a wrong move moves nothing', () => {
    expect(matchingRows(left, start, [move('p1')])).toEqual(['p1', 'p3', 'p4', 'p2']);
    expect(matchingRows(left, start, [move('p2'), move('p4')])).toEqual(['p3', 'p2', 'p1', 'p4']);
    expect(matchingRows(left, start, [move('p1', 'p2')])).toEqual(start);
  });

  it('keeps the log within the 50 moves the server accepts and can still be finished', () => {
    let moves = [] as { leftId: string; rightId: string }[];
    for (let i = 0; i < 80; i += 1) moves = addMove(moves, move('p1', 'p2'), left.length);
    for (const id of left) moves = addMove(moves, move(id), left.length);
    expect(moves).toHaveLength(50);
    expect(moves.slice(-4)).toEqual(left.map((id) => move(id)));
    expect(moves.some((m) => m.leftId !== m.rightId)).toBe(true);
  });
});

describe('fill_blank and the revealed answer', () => {
  it('splits the prompt at its blank, or puts the blank after it', () => {
    expect(splitBlank('我___学生。')).toEqual(['我', '学生。']);
    expect(splitBlank('我＿学生')).toEqual(['我', '学生']);
    expect(splitBlank('Điền từ:')).toEqual(['Điền từ: ', '']);
  });

  it('writes the answer of a wrong attempt as text, and nothing it cannot resolve (G3)', () => {
    expect(correctAnswerText(exercise('mcq'), { optionId: 'b' })).toBe('二');
    expect(correctAnswerText(exercise('fill_blank'), { acceptedTexts: ['是', '系'] })).toBe('是');
    expect(correctAnswerText(exercise('arrange_sentence'), { tokenIds: ['t1', 't2'] })).toBe('我好');
    expect(correctAnswerText(exercise('mcq'), { optionId: 'z' })).toBeNull();
    expect(correctAnswerText(exercise('arrange_sentence'), { tokenIds: ['t9'] })).toBeNull();
  });
});

describe('dictation (M3.7, Q455)', () => {
  const audio = { id: 9, url: '/x', type: 'audio', mimeType: 'audio/wav', duration: 5 };
  const read = (...list: unknown[]) => orderExercises([], activity([], list).standaloneExercises);

  it('reads the input mode and needs ready audio like listening; a lost mode or no audio is unsupported', () => {
    const list = read(
      raw(1, 1, 'dictation', { inputMode: 'hanzi' }, { media: audio }),
      raw(2, 2, 'dictation', { inputMode: 'pinyin' }, { media: audio }),
      raw(3, 3, 'dictation', { inputMode: 'hanzi' }),
      raw(4, 4, 'dictation', { inputMode: 'zhuyin' }, { media: audio }),
      raw(5, 5, 'dictation', {}, { media: audio }),
    );
    expect(list.map((e) => e.kind)).toEqual(['dictation', 'dictation', 'unsupported', 'unsupported', 'unsupported']);
    expect(list[0]).toMatchObject({ kind: 'dictation', inputMode: 'hanzi', mediaId: 9, duration: 5 });
    expect(list[1]).toMatchObject({ inputMode: 'pinyin' });
  });

  it('sends the trimmed text, nothing when empty or longer than the 512 the server takes', () => {
    const [exercise] = read(raw(1, 1, 'dictation', { inputMode: 'pinyin' }, { media: audio }));
    if (!exercise) throw new Error('no exercise');
    const input = (text: string) => ({ optionId: null, tokenIds: [], moves: [], text });
    expect(buildAnswer(exercise, input('  ni3 hao3 '))).toEqual({ text: 'ni3 hao3' });
    expect(buildAnswer(exercise, input('   '))).toBeNull();
    expect(buildAnswer(exercise, input('a'.repeat(512)))).toEqual({ text: 'a'.repeat(512) });
    expect(buildAnswer(exercise, input('a'.repeat(513)))).toBeNull();
  });

  it('sends no Hán characters in pinyin mode, as the web (G7)', () => {
    const [pinyin, hanzi] = read(raw(1, 1, 'dictation', { inputMode: 'pinyin' }, { media: audio }), raw(2, 2, 'dictation', { inputMode: 'hanzi' }, { media: audio }));
    if (!pinyin || !hanzi) throw new Error('no exercise');
    const input = (text: string) => ({ optionId: null, tokenIds: [], moves: [], text });
    expect(buildAnswer(pinyin, input('ni3 好'))).toBeNull();
    expect(buildAnswer(pinyin, input('nǐ hǎo'))).toEqual({ text: 'nǐ hǎo' });
    expect(buildAnswer(hanzi, input('你好'))).toEqual({ text: '你好' });
  });

  it('writes the accepted sentence with the authored pinyin after a miss, the sentence alone without pinyin', () => {
    const [exercise] = read(raw(1, 1, 'dictation', { inputMode: 'hanzi' }, { media: audio }));
    if (!exercise) throw new Error('no exercise');
    expect(correctAnswerText(exercise, { acceptedTexts: ['你好。', '你好'], pinyin: 'nǐ hǎo' })).toBe('你好。 (nǐ hǎo)');
    expect(correctAnswerText(exercise, { acceptedTexts: ['你好。'], pinyin: null })).toBe('你好。');
    expect(correctAnswerText(exercise, { acceptedTexts: ['你好。'] })).toBe('你好。');
  });

  it('keeps the null verdict of an ungraded attempt (speaking_repeat, Q531); anything else is refused', () => {
    const body = (isCorrect: unknown) => ({ success: true, meta, data: { attemptId: 3, isCorrect, score: null, explanation: null } });
    expect(parseAttempt(body(null)).isCorrect).toBeNull();
    expect(() => parseAttempt(body('yes'))).toThrow();
  });

  it('keeps the tone-mismatch flag and the authored pinyin of a wrong attempt; any other flag value is dropped', () => {
    const body = (data: object) => ({ success: true, meta, data: { attemptId: 3, isCorrect: false, explanation: null, ...data } });
    const answer = { acceptedTexts: ['你好'], caseSensitive: false, pinyin: 'nǐ hǎo' };
    expect(parseAttempt(body({ toneMismatch: true, correctAnswer: answer }))).toMatchObject({ toneMismatch: true, correctAnswer: { acceptedTexts: ['你好'], pinyin: 'nǐ hǎo' } });
    expect(parseAttempt(body({ correctAnswer: answer })).toneMismatch).toBeUndefined();
    expect(parseAttempt(body({ toneMismatch: 'yes' })).toneMismatch).toBeUndefined();
  });
});
