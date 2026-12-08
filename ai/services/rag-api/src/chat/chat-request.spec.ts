import { parseChatBody } from './chat-request';

const base = {
  turnId: '3f2c9a52-6a51-4d0e-9a55-0c2f6f1f8a10',
  mode: 'assistant',
  level: 'HSK1',
  message: '喜欢 nghĩa là gì?',
  history: [],
};
const question = {
  source: 'exam',
  type: 'single_choice',
  skill: 'reading',
  sectionTitle: 'Đọc hiểu',
  sectionInstruction: 'Chọn đáp án đúng',
  groupTitle: 'Phần 1',
  groupInstruction: 'Đọc đoạn văn',
  passage: '我喜欢喝茶。',
  content: '他喜欢喝什么？',
  options: ['茶', '水'],
  learnerAnswer: '水',
  correctAnswer: '茶',
  explanation: 'Trong bài nói 喝茶.',
  isCorrect: false,
  hasUnseenMedia: false,
};
const summary = {
  currentLevel: 'HSK1',
  targetLevel: 'HSK2',
  lessons: { completed: 7, inProgress: 1, daysSinceLastActivity: 3 },
  exams: [
    { level: 'HSK1', daysAgo: 5, skills: [{ skill: 'listening', score: 60 }] },
  ],
  review: { dueToday: 18, frequentLapses: ['几', '哪儿'] },
  weakSkills: ['listening'],
  suggestedActions: [
    { id: 'a1', label: 'Ôn 18 thẻ đến hạn', target: { type: 'review' } },
  ],
};
const explain = { ...base, mode: 'explain', question };
const coach = { ...base, mode: 'coach', summary };
const roleplay = { ...base, mode: 'roleplay', scenario: 'tập gọi món' };
const extra = { key: 'word:7', title: '把 bǎ', text: '把 bǎ: cầm, nắm' };

describe('parseChatBody (chat-spec §6.2)', () => {
  it('accepts the smallest assistant request and fills extraSources', () => {
    expect(parseChatBody(base)).toEqual({ ...base, extraSources: [] });
  });

  it('accepts every field of every mode as sent', () => {
    const history = [
      { role: 'user', text: '你好' },
      { role: 'model', text: 'Xin chào!' },
    ];
    expect(
      parseChatBody({ ...explain, history, extraSources: [extra] }),
    ).toEqual({
      ...explain,
      history,
      extraSources: [extra],
    });
    expect(parseChatBody(coach)).toEqual({ ...coach, extraSources: [] });
    expect(parseChatBody(roleplay)).toEqual({ ...roleplay, extraSources: [] });
    expect(parseChatBody({ ...base, mode: 'roleplay' })).not.toBeNull();
    expect(parseChatBody({ ...base, level: 'HSK7_9' })).not.toBeNull();
  });

  it('accepts the optional parts of a question and of a summary left out or null', () => {
    const bare = {
      source: 'exercise',
      type: 'fill_blank',
      content: '',
      learnerAnswer: null,
      correctAnswer: null,
      hasUnseenMedia: true,
    };
    expect(parseChatBody({ ...explain, question: bare })?.question).toEqual(
      bare,
    );
    const empty = {
      currentLevel: 'HSK3',
      targetLevel: null,
      lessons: { completed: 0, inProgress: 0, daysSinceLastActivity: null },
      exams: [],
      review: { dueToday: 0, frequentLapses: [] },
      weakSkills: [],
      suggestedActions: [],
    };
    expect(parseChatBody({ ...coach, summary: empty })?.summary).toEqual(empty);
  });

  it.each(['review', 'exam', 'lesson'])(
    'accepts a suggested action with target type %s (evaluation set, M7.4c6)',
    (type) => {
      const action = { id: 'a1', label: 'x', target: { type } };
      expect(
        parseChatBody({
          ...coach,
          summary: { ...summary, suggestedActions: [action] },
        })?.summary?.suggestedActions,
      ).toEqual([action]);
    },
  );

  it('accepts texts at their limits', () => {
    expect(parseChatBody({ ...base, turnId: 'a'.repeat(64) })).not.toBeNull();
    expect(
      parseChatBody({ ...base, message: '好'.repeat(1400) }),
    ).not.toBeNull();
    expect(
      parseChatBody({ ...roleplay, scenario: 'm'.repeat(280) }),
    ).not.toBeNull();
    expect(
      parseChatBody({
        ...base,
        history: Array.from({ length: 6 }, () => ({
          role: 'model',
          text: 'a'.repeat(2000),
        })),
        extraSources: Array.from({ length: 5 }, (_item, index) => ({
          key: `word:${index}`,
          title: 't'.repeat(200),
          text: 'x'.repeat(2000),
        })),
      }),
    ).not.toBeNull();
    // 6000 characters of JSON exactly: the backend's RAG_QUESTION_MAX_CHARS.
    const fitting = { ...question, passage: '' };
    fitting.passage = '文'.repeat(6000 - JSON.stringify(fitting).length);
    expect(JSON.stringify(fitting)).toHaveLength(6000);
    expect(parseChatBody({ ...explain, question: fitting })).not.toBeNull();
  });

  it('counts message and scenario in code points, as the gateway does', () => {
    // class-validator's @Length takes a surrogate pair for one character.
    for (const astral of ['😀', '𠀀']) {
      for (const count of [1000, 1400]) {
        expect(
          parseChatBody({ ...base, message: astral.repeat(count) }),
        ).not.toBeNull();
      }
      for (const count of [200, 280]) {
        expect(
          parseChatBody({ ...roleplay, scenario: astral.repeat(count) }),
        ).not.toBeNull();
      }
      expect(
        parseChatBody({ ...base, message: astral.repeat(1401) }),
      ).toBeNull();
      expect(
        parseChatBody({ ...roleplay, scenario: astral.repeat(281) }),
      ).toBeNull();
    }
    // Other texts keep their UTF-16 limits: the backend cuts them that way.
    expect(
      parseChatBody({
        ...base,
        history: [{ role: 'model', text: '😀'.repeat(1001) }],
      }),
    ).toBeNull();
  });

  const with_ = (path: string[], value: unknown, from: object = base) => {
    const copy = structuredClone(from) as Record<string, unknown>;
    let at: Record<string, unknown> = copy;
    for (const key of path.slice(0, -1))
      at = at[key] as Record<string, unknown>;
    at[path.at(-1) ?? ''] = value;
    return copy;
  };

  it.each<[string, unknown]>([
    ['a list', [base]],
    ['a string', 'x'],
    ['null', null],
    ['an unknown key', { ...base, sessionId: 's' }],
    ['a missing turnId', with_(['turnId'], undefined)],
    ['an empty turnId', with_(['turnId'], '')],
    ['a turnId of 65 characters', with_(['turnId'], 'a'.repeat(65))],
    ['a turnId with other characters', with_(['turnId'], 'a b')],
    ['a turnId with a line break', with_(['turnId'], 'a\nb')],
    ['a numeric turnId', with_(['turnId'], 7)],
    ['an unknown mode', with_(['mode'], 'tutor')],
    ['a missing mode', with_(['mode'], undefined)],
    ['an unknown level', with_(['level'], 'HSK7')],
    ['a lower-case level', with_(['level'], 'hsk1')],
    ['a missing level', with_(['level'], undefined)],
    ['an empty message', with_(['message'], '')],
    ['a blank message', with_(['message'], '  \n')],
    ['a message of 1401 characters', with_(['message'], 'a'.repeat(1401))],
    ['a message that is not a string', with_(['message'], ['a'])],
    ['a missing history', with_(['history'], undefined)],
    ['a history that is not a list', with_(['history'], {})],
    [
      'seven history items',
      with_(
        ['history'],
        Array.from({ length: 7 }, () => ({ role: 'user', text: 'a' })),
      ),
    ],
    [
      'a history item with another role',
      with_(['history'], [{ role: 'system', text: 'a' }]),
    ],
    ['a history item without text', with_(['history'], [{ role: 'user' }])],
    [
      'a history item with empty text',
      with_(['history'], [{ role: 'user', text: '' }]),
    ],
    [
      'a history item with an unknown key',
      with_(['history'], [{ role: 'user', text: 'a', at: 1 }]),
    ],
    [
      'a history text of 2001 characters',
      with_(['history'], [{ role: 'model', text: 'a'.repeat(2001) }]),
    ],
    ['a history item that is a string', with_(['history'], ['a'])],
    ['an empty scenario', with_(['scenario'], '', roleplay)],
    [
      'a scenario of 281 characters',
      with_(['scenario'], 'a'.repeat(281), roleplay),
    ],
    ['a scenario that is not a string', with_(['scenario'], 3, roleplay)],
    ['a scenario outside roleplay', { ...base, scenario: 'tập gọi món' }],
    ['a question outside explain', { ...base, question }],
    ['a summary outside coach', { ...base, summary }],
    ['a summary in explain', { ...explain, summary }],
    ['explain without a question', { ...base, mode: 'explain' }],
    ['coach without a summary', { ...base, mode: 'coach' }],
    ['a question that is a list', with_(['question'], [question], explain)],
    [
      'a question with an unknown key',
      with_(['question', 'questionId'], 5, explain),
    ],
    [
      'a question with another source',
      with_(['question', 'source'], 'quiz', explain),
    ],
    [
      'a question without content',
      with_(['question', 'content'], undefined, explain),
    ],
    [
      'a question without learnerAnswer',
      with_(['question', 'learnerAnswer'], undefined, explain),
    ],
    [
      'a question with a numeric answer',
      with_(['question', 'correctAnswer'], 2, explain),
    ],
    [
      'a question with a null passage',
      with_(['question', 'passage'], null, explain),
    ],
    [
      'question options that are not strings',
      with_(['question', 'options'], ['茶', 2], explain),
    ],
    [
      'a question with isCorrect as text',
      with_(['question', 'isCorrect'], 'no', explain),
    ],
    [
      'a question without hasUnseenMedia',
      with_(['question', 'hasUnseenMedia'], undefined, explain),
    ],
    [
      'a question of 6001 characters of JSON',
      with_(
        ['question', 'passage'],
        '文'.repeat(6001 - JSON.stringify({ ...question, passage: '' }).length),
        explain,
      ),
    ],
    ['a summary with an unknown key', with_(['summary', 'streak'], 4, coach)],
    [
      'a summary without lessons',
      with_(['summary', 'lessons'], undefined, coach),
    ],
    [
      'a summary level that is no level',
      with_(['summary', 'currentLevel'], 'B1', coach),
    ],
    [
      'a summary lessons count that is negative',
      with_(['summary', 'lessons', 'completed'], -1, coach),
    ],
    [
      'a summary lessons count that is a fraction',
      with_(['summary', 'lessons', 'inProgress'], 1.5, coach),
    ],
    [
      'an unknown key in lessons',
      with_(['summary', 'lessons', 'lastActivityAt'], '2026-12-01', coach),
    ],
    [
      'an exam with an unknown key',
      with_(
        ['summary', 'exams'],
        [{ ...summary.exams[0], attemptId: 9 }],
        coach,
      ),
    ],
    [
      'an exam skill with a text score',
      with_(
        ['summary', 'exams'],
        [
          {
            level: 'HSK1',
            daysAgo: 1,
            skills: [{ skill: 'reading', score: '60' }],
          },
        ],
        coach,
      ),
    ],
    [
      'eleven exams',
      with_(
        ['summary', 'exams'],
        Array.from({ length: 11 }, () => summary.exams[0]),
        coach,
      ),
    ],
    [
      'an unknown key in review',
      with_(['summary', 'review', 'cards'], [], coach),
    ],
    [
      'twenty-one frequent lapses',
      with_(
        ['summary', 'review', 'frequentLapses'],
        Array.from({ length: 21 }, () => '几'),
        coach,
      ),
    ],
    [
      'a lapse of 41 characters',
      with_(['summary', 'review', 'frequentLapses'], ['几'.repeat(41)], coach),
    ],
    [
      'weak skills that are not strings',
      with_(['summary', 'weakSkills'], [1], coach),
    ],
    [
      'an action with an unknown key',
      with_(
        ['summary', 'suggestedActions'],
        [{ ...summary.suggestedActions[0], url: '/x' }],
        coach,
      ),
    ],
    [
      'an action id with other characters',
      with_(
        ['summary', 'suggestedActions'],
        [{ id: 'a 1', label: 'x', target: { type: 'review' } }],
        coach,
      ),
    ],
    [
      'an action with another target',
      with_(
        ['summary', 'suggestedActions'],
        [{ id: 'a1', label: 'x', target: { type: 'path' } }],
        coach,
      ),
    ],
    [
      'an action target with an unknown key',
      with_(
        ['summary', 'suggestedActions'],
        [{ id: 'a1', label: 'x', target: { type: 'review', id: 3 } }],
        coach,
      ),
    ],
    [
      'an action label of 201 characters',
      with_(
        ['summary', 'suggestedActions'],
        [{ id: 'a1', label: 'x'.repeat(201), target: { type: 'review' } }],
        coach,
      ),
    ],
    [
      'eleven actions',
      with_(
        ['summary', 'suggestedActions'],
        Array.from({ length: 11 }, () => summary.suggestedActions[0]),
        coach,
      ),
    ],
    ['extraSources that is not a list', { ...base, extraSources: extra }],
    [
      'six extra sources',
      { ...base, extraSources: Array.from({ length: 6 }, () => extra) },
    ],
    [
      'an extra source of another type',
      { ...base, extraSources: [{ ...extra, key: 'grammar:HSK1-G001' }] },
    ],
    [
      'an extra source key without digits',
      { ...base, extraSources: [{ ...extra, key: 'word:x' }] },
    ],
    [
      'an extra source key of 33 characters',
      { ...base, extraSources: [{ ...extra, key: `word:${'1'.repeat(28)}` }] },
    ],
    [
      'an extra source with an unknown key',
      { ...base, extraSources: [{ ...extra, score: 1 }] },
    ],
    [
      'an extra source without a title',
      { ...base, extraSources: [{ key: 'word:7', text: 'x' }] },
    ],
    [
      'an extra source title of 201 characters',
      { ...base, extraSources: [{ ...extra, title: 't'.repeat(201) }] },
    ],
    [
      'an extra source text of 2001 characters',
      { ...base, extraSources: [{ ...extra, text: 'x'.repeat(2001) }] },
    ],
    [
      'an extra source with empty text',
      { ...base, extraSources: [{ ...extra, text: '' }] },
    ],
  ])('refuses %s', (_name, body) => {
    expect(parseChatBody(body)).toBeNull();
  });
});
