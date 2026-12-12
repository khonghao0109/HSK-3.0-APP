import { describe, expect, it } from 'vitest';

import {
  buildAnswer,
  DICTATION_MAX_LENGTH,
  firstPendingIndex,
  formatClock,
  hasHan,
  isBarPlayed,
  matchingProgress,
  matchingRightOrder,
  matchingRows,
  IDEMPOTENCY_KEY_PATTERN,
  newAttemptKey,
  orderPlayerExercises,
  progressClass,
  readDictationMiss,
  splitBlank,
  topicToClose,
  WAVE_BARS,
  withPinyin,
  type PlayerExercise,
} from './lesson-player-model';

function raw(
  id: number,
  orderIndex: number,
  type = 'mcq',
  latestAttempt: unknown = null,
  content: unknown = {
    options: [
      { id: 'a', text: '商店' },
      { id: 'b', text: '超市' },
    ],
  },
) {
  return { id, type, prompt: `Câu ${id}`, content, orderIndex, latestAttempt };
}

const EMPTY = { optionId: null, tokenIds: [], text: '' };

describe('orderPlayerExercises', () => {
  it('orders topics, then their exercises, then standalone ones', () => {
    const list = orderPlayerExercises(
      [
        { id: 2, orderIndex: 2, exercises: [raw(21, 2), raw(20, 1)] },
        { id: 1, orderIndex: 1, exercises: [raw(11, 1), raw(10, 1)] },
      ],
      [raw(31, 2), raw(30, 1)],
    );
    expect(list.map((exercise) => exercise.id)).toEqual([
      10, 11, 20, 21, 30, 31,
    ]);
  });

  it('reads mcq options and arrange tokens', () => {
    const [mcq, arrange, fill] = orderPlayerExercises(
      [],
      [
        raw(1, 1),
        raw(2, 2, 'arrange_sentence', null, {
          tokens: [
            { id: 't1', text: '我' },
            { id: 't2', text: '想' },
          ],
        }),
        raw(3, 3, 'fill_blank', null, {}),
      ],
    );
    expect(mcq).toEqual({
      id: 1,
      topicId: null,
      prompt: 'Câu 1',
      answered: false,
      kind: 'mcq',
      options: [
        { id: 'a', text: '商店' },
        { id: 'b', text: '超市' },
      ],
    });
    expect(arrange).toMatchObject({
      kind: 'arrange_sentence',
      tokens: [
        { id: 't1', text: '我' },
        { id: 't2', text: '想' },
      ],
    });
    expect(fill).toMatchObject({ kind: 'fill_blank' });
  });

  it.each([
    ['listening_choice', undefined],
    ['speaking_repeat', {}],
    ['mcq', { options: [{ id: 'a', text: 'A' }] }],
    [
      'mcq',
      {
        options: [
          { id: 'a', text: 'A' },
          { id: 'a', text: 'B' },
        ],
      },
    ],
    [
      'mcq',
      {
        options: [
          { id: 1, text: 'A' },
          { id: 'b', text: 'B' },
        ],
      },
    ],
    ['mcq', null],
    ['arrange_sentence', { tokens: 'abc' }],
  ])('makes %s with content %j unsupported (Q48)', (type, content) => {
    const [exercise] = orderPlayerExercises(
      [],
      [raw(1, 1, type, null, content)],
    );
    expect(exercise?.kind).toBe('unsupported');
  });

  it('reads listening_choice options and its audio (M2.5c)', () => {
    const [listening] = orderPlayerExercises(
      [],
      [
        {
          ...raw(1, 1, 'listening_choice'),
          media: { id: 7, url: 'x', type: 'audio', duration: 3 },
        },
      ],
    );
    expect(listening).toEqual({
      id: 1,
      topicId: null,
      prompt: 'Câu 1',
      answered: false,
      kind: 'listening',
      options: [
        { id: 'a', text: '商店' },
        { id: 'b', text: '超市' },
      ],
      media: { id: 7, duration: 3 },
    });
  });

  it.each([
    [
      { id: 7, duration: null },
      { id: 7, duration: null },
    ],
    [
      { id: 7, duration: -1 },
      { id: 7, duration: null },
    ],
    [{ id: 7 }, { id: 7, duration: null }],
  ])('keeps media %j as %j', (media, expected) => {
    const [listening] = orderPlayerExercises(
      [],
      [{ ...raw(1, 1, 'listening_choice'), media }],
    );
    expect(listening).toMatchObject({ kind: 'listening', media: expected });
  });

  it.each([null, {}, { id: 0 }, { id: '7' }, { id: 1.5 }, 'media'])(
    'keeps listening_choice with media %j a coming-soon card (Q48)',
    (media) => {
      const [exercise] = orderPlayerExercises(
        [],
        [{ ...raw(1, 1, 'listening_choice'), media }],
      );
      expect(exercise?.kind).toBe('unsupported');
    },
  );

  it('ignores media on other types', () => {
    const [mcq] = orderPlayerExercises(
      [],
      [{ ...raw(1, 1), media: { id: 7, duration: 3 } }],
    );
    expect(mcq).not.toHaveProperty('media');
  });

  it('marks an exercise with a latest attempt as answered', () => {
    const list = orderPlayerExercises(
      [],
      [raw(1, 1, 'mcq', { attemptId: 9 }), raw(2, 2)],
    );
    expect(list.map((exercise) => exercise.answered)).toEqual([true, false]);
  });
});

describe('firstPendingIndex', () => {
  it('starts at the first exercise without an attempt', () => {
    const list = orderPlayerExercises(
      [],
      [raw(1, 1, 'mcq', { attemptId: 1 }), raw(2, 2), raw(3, 3)],
    );
    expect(firstPendingIndex(list)).toBe(1);
  });

  it('returns the length when every exercise has an attempt', () => {
    const list = orderPlayerExercises(
      [],
      [raw(1, 1, 'mcq', { attemptId: 1 }), raw(2, 2, 'mcq', { attemptId: 2 })],
    );
    expect(firstPendingIndex(list)).toBe(2);
    expect(firstPendingIndex([])).toBe(0);
  });
});

describe('topicToClose (Q58)', () => {
  const list = orderPlayerExercises(
    [
      { id: 1, orderIndex: 1, exercises: [raw(10, 1), raw(11, 2)] },
      { id: 2, orderIndex: 2, exercises: [raw(20, 1)] },
    ],
    [raw(30, 1)],
  );

  it('keeps the topic of each exercise, null for standalone ones', () => {
    expect(list.map((exercise) => exercise.topicId)).toEqual([1, 1, 2, null]);
  });

  it('closes a topic after its last exercise once all of it is answered', () => {
    expect(topicToClose(list, 1, new Set([10, 11]))).toBe(1);
    expect(topicToClose(list, 2, new Set([20]))).toBe(2);
  });

  it('does not close before the last exercise, with one unanswered, or for standalone ones', () => {
    expect(topicToClose(list, 0, new Set([10, 11]))).toBeNull();
    expect(topicToClose(list, 1, new Set([11]))).toBeNull();
    expect(topicToClose(list, 3, new Set([10, 11, 20, 30]))).toBeNull();
  });
});

describe('buildAnswer', () => {
  const mcq: PlayerExercise = {
    id: 1,
    topicId: null,
    prompt: 'p',
    answered: false,
    kind: 'mcq',
    options: [
      { id: 'a', text: 'A' },
      { id: 'b', text: 'B' },
    ],
  };
  const arrange: PlayerExercise = {
    id: 2,
    topicId: null,
    prompt: 'p',
    answered: false,
    kind: 'arrange_sentence',
    tokens: [
      { id: 't1', text: '我' },
      { id: 't2', text: '想' },
      { id: 't3', text: '买' },
    ],
  };
  const fill: PlayerExercise = {
    id: 3,
    topicId: null,
    prompt: 'p',
    answered: false,
    kind: 'fill_blank',
  };

  it('sends { optionId } for a known option only', () => {
    expect(buildAnswer(mcq, { ...EMPTY, optionId: 'b' })).toEqual({
      optionId: 'b',
    });
    expect(buildAnswer(mcq, EMPTY)).toBeNull();
    expect(buildAnswer(mcq, { ...EMPTY, optionId: 'z' })).toBeNull();
  });

  it('sends { tokenIds } once every token is placed, in placed order', () => {
    expect(
      buildAnswer(arrange, { ...EMPTY, tokenIds: ['t3', 't1', 't2'] }),
    ).toEqual({ tokenIds: ['t3', 't1', 't2'] });
    expect(
      buildAnswer(arrange, { ...EMPTY, tokenIds: ['t1', 't2'] }),
    ).toBeNull();
    expect(
      buildAnswer(arrange, { ...EMPTY, tokenIds: ['t1', 't1', 't2'] }),
    ).toBeNull();
    expect(
      buildAnswer(arrange, { ...EMPTY, tokenIds: ['t1', 't2', 'x'] }),
    ).toBeNull();
  });

  it('sends trimmed { text } of 1 to 4096 characters', () => {
    expect(buildAnswer(fill, { ...EMPTY, text: '  好 ' })).toEqual({
      text: '好',
    });
    expect(buildAnswer(fill, { ...EMPTY, text: '   ' })).toBeNull();
    expect(buildAnswer(fill, { ...EMPTY, text: 'a'.repeat(4096) })).toEqual({
      text: 'a'.repeat(4096),
    });
    expect(buildAnswer(fill, { ...EMPTY, text: 'a'.repeat(4097) })).toBeNull();
  });

  it('never builds an answer for an unsupported exercise', () => {
    expect(
      buildAnswer(
        {
          id: 4,
          topicId: null,
          prompt: 'p',
          answered: false,
          kind: 'unsupported',
        },
        { optionId: 'a', tokenIds: ['a'], text: 'a' },
      ),
    ).toBeNull();
  });
});

describe('player helpers', () => {
  it('splits a prompt around its blank', () => {
    expect(splitBlank('我___你')).toEqual(['我', '你']);
    expect(splitBlank('你＿＿')).toEqual(['你', '']);
    expect(splitBlank('Điền từ')).toEqual(['Điền từ ', '']);
    expect(splitBlank('a_b')).toEqual(['a_b ', '']);
  });

  it('detects Han text', () => {
    expect(hasHan('超市')).toBe(true);
    expect(hasHan('Hello')).toBe(false);
  });

  it('maps progress to a pct class', () => {
    expect(progressClass(0, 0)).toBe('pct-0');
    expect(progressClass(1, 3)).toBe('pct-33');
    expect(progressClass(3, 3)).toBe('pct-100');
    expect(progressClass(5, 3)).toBe('pct-100');
  });

  it('makes a fresh key the backend accepts', () => {
    const first = newAttemptKey();
    expect(first).toMatch(IDEMPOTENCY_KEY_PATTERN);
    expect(newAttemptKey()).not.toBe(first);
  });
});

describe('listening helpers', () => {
  it('has the 67 bars of mẫu 05 (Q55)', () => {
    expect(WAVE_BARS).toHaveLength(67);
  });

  it('plays bars by share of the track', () => {
    expect(WAVE_BARS.filter(([x]) => isBarPlayed(x, 0))).toHaveLength(0);
    expect(WAVE_BARS.filter(([x]) => isBarPlayed(x, 1))).toHaveLength(67);
    expect(WAVE_BARS.filter(([x]) => isBarPlayed(x, 0.5)).length).toBe(
      WAVE_BARS.filter(([x]) => x < 134).length,
    );
  });

  it.each([
    [0, '0:00'],
    [2.9, '0:02'],
    [3, '0:03'],
    [65, '1:05'],
    [600, '10:00'],
    [-1, '0:00'],
    [Number.NaN, '0:00'],
    [Number.POSITIVE_INFINITY, '0:00'],
  ])('formats %d seconds as %s', (seconds, text) => {
    expect(formatClock(seconds)).toBe(text);
  });

  it('builds { optionId } for listening like mcq', () => {
    const listening: PlayerExercise = {
      id: 1,
      topicId: null,
      prompt: 'p',
      answered: false,
      kind: 'listening',
      options: [
        { id: 'a', text: 'A' },
        { id: 'b', text: 'B' },
      ],
      media: { id: 7, duration: 3 },
    };
    expect(buildAnswer(listening, { ...EMPTY, optionId: 'b' })).toEqual({
      optionId: 'b',
    });
    expect(buildAnswer(listening, { ...EMPTY, optionId: 'z' })).toBeNull();
    expect(buildAnswer(listening, EMPTY)).toBeNull();
  });
});

describe('matching (Pha E)', () => {
  const pairs = [
    { id: 'p1', left: '家', leftReading: 'jiā', right: 'nhà' },
    { id: 'p2', left: '爸爸', right: 'bố' },
    { id: 'p3', left: '妈妈', right: 'mẹ' },
    { id: 'p4', left: '哥哥', right: 'anh trai' },
  ];

  it('reads 3 to 5 pairs and orders the right column apart from the left', () => {
    const [exercise] = orderPlayerExercises(
      [],
      [raw(20, 1, 'matching', null, { pairs })],
    );
    expect(exercise).toMatchObject({ kind: 'matching', pairs });
    if (exercise?.kind !== 'matching') throw new Error('not matching');
    expect([...exercise.rightOrder].sort()).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(exercise.rightOrder).not.toEqual(['p1', 'p2', 'p3', 'p4']);
    // Stable for the same exercise, so a reload keeps the board.
    expect(matchingRightOrder(['p1', 'p2', 'p3', 'p4'], 20)).toEqual(
      exercise.rightOrder,
    );
  });

  it.each([
    ['too few pairs', { pairs: pairs.slice(0, 2) }],
    [
      'too many pairs',
      { pairs: [...pairs, ...pairs.map((p) => ({ ...p, id: `${p.id}x` }))] },
    ],
    [
      'a duplicate id',
      { pairs: [...pairs.slice(0, 2), { ...pairs[2], id: 'p1' }] },
    ],
    [
      'a missing right text',
      { pairs: [{ id: 'p1', left: '家' }, ...pairs.slice(1)] },
    ],
    ['no pairs', {}],
  ])('shows %s as unsupported', (_name, content) => {
    expect(
      orderPlayerExercises([], [raw(21, 1, 'matching', null, content)])[0]
        ?.kind,
    ).toBe('unsupported');
  });

  it('locks right pairs, counts wrong moves and answers once every pair is locked', () => {
    const exercise: PlayerExercise = {
      id: 22,
      topicId: null,
      prompt: 'p',
      answered: false,
      kind: 'matching',
      pairs: pairs.slice(0, 3),
      rightOrder: ['p2', 'p3', 'p1'],
    };
    const moves = [
      { leftId: 'p1', rightId: 'p2' },
      { leftId: 'p1', rightId: 'p1' },
      { leftId: 'p2', rightId: 'p2' },
    ];
    expect(matchingProgress(moves)).toEqual({
      locked: new Set(['p1', 'p2']),
      mistakes: 1,
    });
    const input = { optionId: null, tokenIds: [], text: '', moves };
    expect(buildAnswer(exercise, input)).toBeNull();
    const all = [...moves, { leftId: 'p3', rightId: 'p3' }];
    expect(buildAnswer(exercise, { ...input, moves: all })).toEqual({
      moves: all,
    });
  });
});

describe('matching rows (PO 20/11: a matched pair shares one row)', () => {
  const left = ['p1', 'p2', 'p3', 'p4'];
  const start = ['p3', 'p1', 'p4', 'p2'];
  const right = (leftId: string, rightId: string) => ({ leftId, rightId });

  it('puts the matched meaning on the row of its word after each right move', () => {
    const moves = [right('p2', 'p2'), right('p4', 'p4')];
    let order = matchingRows(left, start, []);
    expect(order).toEqual(start);
    for (let index = 0; index < moves.length; index += 1) {
      order = matchingRows(left, start, moves.slice(0, index + 1));
      const matched = moves[index]!.rightId;
      expect(order[left.indexOf(matched)]).toBe(matched);
    }
    expect(order).toEqual(['p3', 'p2', 'p1', 'p4']);
  });

  it('keeps the unmatched meanings in their relative order', () => {
    // p1 (row 0) is matched: p3 leaves row 0; the rest keep p3, p4, p2.
    const order = matchingRows(left, start, [right('p1', 'p1')]);
    expect(order).toEqual(['p1', 'p3', 'p4', 'p2']);
    const open = order.filter((id) => id !== 'p1');
    expect(open).toEqual(start.filter((id) => id !== 'p1'));
  });

  it('a wrong move moves nothing', () => {
    expect(matchingRows(left, start, [right('p1', 'p2')])).toEqual(start);
    const once = matchingRows(left, start, [right('p3', 'p3')]);
    expect(
      matchingRows(left, start, [right('p3', 'p3'), right('p1', 'p4')]),
    ).toEqual(once);
  });

  it('ends with every pair on one row', () => {
    const order = matchingRows(left, start, [
      right('p4', 'p1'),
      ...['p3', 'p1', 'p4', 'p2'].map((id) => right(id, id)),
    ]);
    expect(order).toEqual(left);
  });
});

describe('dictation (M3.7, Q455)', () => {
  const audio = { id: 9, url: 'x', type: 'audio', duration: 4 };

  it.each(['hanzi', 'pinyin'] as const)(
    'reads a %s dictation with its audio',
    (inputMode) => {
      const [exercise] = orderPlayerExercises(
        [],
        [
          {
            ...raw(1, 1, 'dictation', null, { inputMode }),
            media: audio,
          },
        ],
      );
      expect(exercise).toEqual({
        id: 1,
        topicId: null,
        prompt: 'Câu 1',
        answered: false,
        kind: 'dictation',
        inputMode,
        media: { id: 9, duration: 4 },
      });
    },
  );

  it.each([
    [{ inputMode: 'hanzi' }, null],
    [{ inputMode: 'hanzi' }, undefined],
    [{ inputMode: 'zhuyin' }, audio],
    [{}, audio],
    [null, audio],
  ])(
    'keeps a dictation with content %j and media %j a coming-soon card',
    (content, media) => {
      const [exercise] = orderPlayerExercises(
        [],
        [{ ...raw(1, 1, 'dictation', null, content), media }],
      );
      expect(exercise?.kind).toBe('unsupported');
    },
  );

  it('never sends Hán characters in pinyin mode (review 11/12)', () => {
    const pinyin: PlayerExercise = {
      id: 6,
      topicId: null,
      prompt: 'p',
      answered: false,
      kind: 'dictation',
      inputMode: 'pinyin',
      media: { id: 9, duration: null },
    };
    expect(buildAnswer(pinyin, { ...EMPTY, text: '你好' })).toBeNull();
    expect(buildAnswer(pinyin, { ...EMPTY, text: 'ni3 好' })).toBeNull();
    expect(
      buildAnswer(
        { ...pinyin, inputMode: 'hanzi' },
        { ...EMPTY, text: '你好' },
      ),
    ).toEqual({ text: '你好' });
  });

  it('sends trimmed { text } of 1 to 512 characters', () => {
    const dictation: PlayerExercise = {
      id: 5,
      topicId: null,
      prompt: 'p',
      answered: false,
      kind: 'dictation',
      inputMode: 'pinyin',
      media: { id: 9, duration: null },
    };
    expect(DICTATION_MAX_LENGTH).toBe(512);
    expect(buildAnswer(dictation, { ...EMPTY, text: ' nǐ hǎo \n' })).toEqual({
      text: 'nǐ hǎo',
    });
    expect(buildAnswer(dictation, { ...EMPTY, text: ' \n ' })).toBeNull();
    expect(buildAnswer(dictation, { ...EMPTY, text: 'a'.repeat(512) })).toEqual(
      { text: 'a'.repeat(512) },
    );
    expect(
      buildAnswer(dictation, { ...EMPTY, text: 'a'.repeat(513) }),
    ).toBeNull();
  });

  it('reads the authored pinyin and the tone flag of a miss', () => {
    const body = (data: object) => ({ success: true, data });
    expect(
      readDictationMiss(
        body({
          isCorrect: false,
          toneMismatch: true,
          correctAnswer: {
            acceptedTexts: ['你好'],
            caseSensitive: false,
            pinyin: 'nǐ hǎo',
          },
        }),
      ),
    ).toEqual({ pinyin: 'nǐ hǎo', toneMismatch: true });
    expect(
      readDictationMiss(
        body({
          isCorrect: false,
          toneMismatch: 'yes',
          correctAnswer: { acceptedTexts: ['你好'], pinyin: null },
        }),
      ),
    ).toEqual({ pinyin: null, toneMismatch: false });
    expect(readDictationMiss(body({ isCorrect: true }))).toEqual({
      pinyin: null,
      toneMismatch: false,
    });
    expect(readDictationMiss(null)).toEqual({
      pinyin: null,
      toneMismatch: false,
    });
  });

  it('adds the pinyin after the sentence when there is one', () => {
    expect(withPinyin('你好。', 'nǐ hǎo')).toBe('你好。 (nǐ hǎo)');
    expect(withPinyin('你好。', null)).toBe('你好。');
    expect(withPinyin('你好。', '  ')).toBe('你好。');
  });
});
