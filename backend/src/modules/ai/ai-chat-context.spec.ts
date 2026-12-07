import type { ExamSnapshotPayload } from '../exam/exam-snapshot.builder';
import { buildExamQuestion, buildExerciseQuestion } from './ai-chat-context';

const media = {
  mediaId: 4242,
  kind: 'audio' as const,
  mimeType: null,
  durationMs: null,
};
const base = {
  orderIndex: 1,
  questionId: 9911,
  questionVersion: 3,
  skill: 'reading' as const,
  audio: null,
  image: null,
};
const payload: ExamSnapshotPayload = {
  schemaVersion: 1,
  test: {
    id: 5577,
    title: 'Đề nhận diện 5577',
    instruction: null,
    levelCode: 'HSK2',
    durationMinutes: 60,
    passScore: null,
    maxScore: 200,
    scoringVersion: 'hsk-p0-v1',
  },
  sections: [
    {
      key: 's1',
      orderIndex: 1,
      skill: 'reading',
      title: 'Đọc hiểu',
      instruction: 'Chọn đáp án đúng',
      maxScore: 100,
      groups: [
        {
          key: 'g1',
          orderIndex: 1,
          title: 'Phần 1',
          instruction: null,
          content: {
            passages: [
              { id: 'p1', text: '他昨天去北京了。' },
              { id: 'p2', text: '他很高兴。' },
            ],
          },
          audio: media,
          image: null,
          questions: [
            {
              ...base,
              key: 'q1',
              type: 'mcq',
              content: '他昨天去哪儿了？',
              answers: {
                options: [
                  { id: 'A', text: '上海', isCorrect: false },
                  { id: 'B', text: '北京', isCorrect: true },
                ],
              },
              correctAnswer: { optionId: 'B' },
              explanation: '短文说“去北京了”。',
            },
            {
              ...base,
              key: 'q2',
              type: 'arrange_sentence',
              content: 'Sắp xếp thành câu',
              answers: {
                tokens: [
                  { id: 't1', text: '学生' },
                  { id: 't2', text: '我' },
                  { id: 't3', text: '是' },
                ],
              },
              correctAnswer: { tokenIds: ['t2', 't3', 't1'] },
              explanation: null,
            },
          ],
        },
        {
          key: 'g2',
          orderIndex: 2,
          title: null,
          instruction: null,
          content: null,
          audio: null,
          image: null,
          questions: [
            {
              ...base,
              key: 'q3',
              type: 'fill_blank',
              content: '我___学生。',
              answers: {},
              correctAnswer: {
                acceptedTexts: ['是', '也是'],
                caseSensitive: false,
              },
              explanation: null,
            },
            {
              ...base,
              key: 'q4',
              type: 'true_false',
              content: '他是老师。',
              answers: {},
              correctAnswer: { value: false },
              explanation: null,
            },
          ],
        },
      ],
    },
  ],
};

describe('buildExamQuestion (chat-spec §6.1: the backend reads the question)', () => {
  it('builds a multiple-choice question from the snapshot, in words and without any id', () => {
    const question = buildExamQuestion(payload, 'q1', { choice: 'A' }, false);
    expect(question).toEqual({
      source: 'exam',
      type: 'mcq',
      skill: 'reading',
      sectionTitle: 'Đọc hiểu',
      sectionInstruction: 'Chọn đáp án đúng',
      groupTitle: 'Phần 1',
      content: '他昨天去哪儿了？',
      options: ['上海', '北京'],
      learnerAnswer: '上海',
      correctAnswer: '北京',
      explanation: '短文说“去北京了”。',
      isCorrect: false,
      hasUnseenMedia: true,
    });
    const sent = JSON.stringify(question);
    for (const secret of [
      '5577',
      '9911',
      '4242',
      'Đề nhận diện',
      'q1',
      'g1',
      '他很高兴',
    ])
      expect(sent).not.toContain(secret);
  });

  it('shows an arranged sentence as words, not as the masked token ids', () => {
    expect(
      buildExamQuestion(
        payload,
        'q2',
        { order: ['t1', 't2', 't3'] },
        undefined,
      ),
    ).toMatchObject({
      options: ['学生', '我', '是'],
      learnerAnswer: '学生 我 是',
      correctAnswer: '我 是 学生',
    });
  });

  it('reads the other answer shapes, an empty answer and an unknown grading', () => {
    const blank = buildExamQuestion(payload, 'q3', undefined, undefined);
    expect(blank).toEqual({
      source: 'exam',
      type: 'fill_blank',
      skill: 'reading',
      sectionTitle: 'Đọc hiểu',
      sectionInstruction: 'Chọn đáp án đúng',
      content: '我___学生。',
      learnerAnswer: null,
      correctAnswer: '是 | 也是',
      hasUnseenMedia: false,
    });
    expect(
      buildExamQuestion(payload, 'q3', { text: '不' }, false),
    ).toMatchObject({ learnerAnswer: '不', isCorrect: false });
    expect(
      buildExamQuestion(payload, 'q4', { value: true }, false),
    ).toMatchObject({ learnerAnswer: 'true', correctAnswer: 'false' });
  });

  it('knows no question under another key', () => {
    expect(buildExamQuestion(payload, 'q99', undefined, undefined)).toBeNull();
  });

  // Neither web nor mobile renders a group's content, so no key of it is text
  // the learner has seen (chat-spec §6.2).
  it.each<[string, ExamSnapshotPayload['sections'][0]['groups'][0]['content']]>(
    [
      ['a string', '短文：小王今天不上班。'],
      [
        'passages with a text',
        { passages: [{ id: 'psg-9f3a', text: '小王今天不上班。' }] },
      ],
      ['a path', '/var/content/hsk2/reading-01.json'],
      ['a URL', 'https://cdn.example.com/hsk2/reading-01.mp3'],
      [
        'nested objects',
        {
          blocks: [{ text: '小李明天休息。', meta: { sourceKey: 'hsk2:g1' } }],
          image: { url: 'https://cdn.example.com/p.png', code: 'IMG_0042' },
        },
      ],
    ],
  )("nothing of a group's content reaches the question: %s", (_, content) => {
    const question = buildExamQuestion(
      {
        ...payload,
        sections: payload.sections.map((section) => ({
          ...section,
          groups: section.groups.map((group) =>
            group.key === 'g1' ? { ...group, content } : group,
          ),
        })),
      },
      'q1',
      undefined,
      undefined,
    );
    expect(question).not.toBeNull();
    expect(question).not.toHaveProperty('passage');
    const sent = JSON.stringify(question);
    for (const leaked of [
      '短文：',
      '小王今天不上班',
      'psg-9f3a',
      '/var/content',
      'cdn.example.com',
      '小李明天休息',
      'hsk2:g1',
      'IMG_0042',
    ])
      expect(sent).not.toContain(leaked);
  });
});

describe('buildExerciseQuestion', () => {
  const snapshot = {
    exerciseId: 8811,
    lessonId: 8822,
    topicId: 8833,
    exerciseVersion: 2,
    type: 'listening_choice',
    prompt: 'Nghe và chọn',
    content: {
      options: [
        { id: 'o1', text: '茶' },
        { id: 'o2', text: '水' },
      ],
    },
    authoritativeAnswer: { optionId: 'o2' },
    explanation: '录音里说“水”。',
    media: { id: 7766, url: 'https://cdn.example.com/a.mp3', type: 'audio' },
    scoringVersion: 'v1',
  };

  it('builds the question from the content snapshot, the answer and the grading', () => {
    const question = buildExerciseQuestion(snapshot, { optionId: 'o1' }, false);
    expect(question).toEqual({
      source: 'exercise',
      type: 'listening_choice',
      content: 'Nghe và chọn',
      options: ['茶', '水'],
      learnerAnswer: '茶',
      correctAnswer: '水',
      explanation: '录音里说“水”。',
      isCorrect: false,
      hasUnseenMedia: true,
    });
    const sent = JSON.stringify(question);
    for (const secret of ['8811', '8822', '8833', '7766', 'cdn.example.com'])
      expect(sent).not.toContain(secret);
  });

  it('reads arranged tokens, accepted texts and matching pairs', () => {
    expect(
      buildExerciseQuestion(
        {
          type: 'arrange_sentence',
          prompt: 'Sắp xếp',
          content: {
            tokens: [
              { id: 'a', text: '我' },
              { id: 'b', text: '好' },
            ],
          },
          authoritativeAnswer: { tokenIds: ['a', 'b'] },
          explanation: null,
          media: null,
        },
        { tokenIds: ['b', 'a'] },
        false,
      ),
    ).toMatchObject({
      learnerAnswer: '好 我',
      correctAnswer: '我 好',
      hasUnseenMedia: false,
    });
    expect(
      buildExerciseQuestion(
        {
          type: 'matching',
          prompt: 'Nối',
          content: {
            pairs: [
              {
                id: 'p1',
                left: '你好',
                leftReading: 'nǐ hǎo',
                right: 'xin chào',
              },
            ],
          },
          authoritativeAnswer: {},
        },
        { moves: [{ leftId: 'p1', rightId: 'p1' }] },
        true,
      ),
    ).toMatchObject({
      learnerAnswer: null,
      correctAnswer: '你好 = xin chào',
      isCorrect: true,
    });
  });

  it('refuses a snapshot it cannot read', () => {
    for (const broken of [null, 'x', [], { type: 'mcq' }, { prompt: 'a' }])
      expect(buildExerciseQuestion(broken, {}, true)).toBeNull();
  });
});
