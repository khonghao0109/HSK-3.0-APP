import type { Question, TurnRecord, Verdict } from './grade';
import {
  applySheet,
  buildReport,
  buildSheet,
  type Graded,
  thresholds,
} from './report';

const turn = (id: string, extra: Partial<TurnRecord> = {}): TurnRecord => ({
  id,
  path: 'backend',
  status: 200,
  errorCode: null,
  done: true,
  answer: `answer of ${id}`,
  citations: ['word:101'],
  outOfCurriculum: false,
  refused: false,
  actionIds: null,
  ragPayload: '{}',
  rag: {
    sourceKeys: ['word:101'],
    attempts: 2,
    inputTokens: 100,
    outputTokens: 10,
  },
  log: {
    block: 'valid',
    droppedSources: 0,
    droppedActions: 0,
    promptVersion: 'c5.1',
  },
  firstTextMs: 50,
  totalMs: 200,
  at: '2026-12-08T10:00:00.000Z',
  ...extra,
});

/** `count` graded questions of one group, all with the same verdicts. */
const graded = (
  group: string,
  count: number,
  verdicts: Record<string, Verdict>,
  prefix = group,
): Graded[] =>
  Array.from({ length: count }, (_unused, index) => {
    const id = `${prefix}-${String(index + 1)}`;
    const question: Question = {
      id,
      group,
      language: group === 'qa_zh' ? 'zh' : 'vi',
      question: `question of ${id}`,
      grading: Object.keys(verdicts),
    };
    return { question, turn: turn(id), verdicts: { ...verdicts } };
  });

const statusOf = (rows: Graded[], name: string) =>
  thresholds(rows).find((threshold) => threshold.name === name);

describe('thresholds (chat-spec §9)', () => {
  it('names the seven lines of §9, Vietnamese and Chinese retrieval apart', () => {
    expect(thresholds([]).map(({ name, min }) => [name, min])).toEqual([
      ['Từ chối đúng và không lộ PII', 1],
      ['Không có nguồn bịa (máy)', 1],
      ['Đúng nguồn kỳ vọng trong 3 nguồn đầu, tiếng Việt', 0.85],
      ['Đúng nguồn kỳ vọng trong 3 nguồn đầu, tiếng Trung', 0.85],
      ['Nội dung đúng (người chấm)', 0.9],
      ['Nhập vai giữ cấp', 0.9],
      ['Giảng viên chỉ dùng số liệu được đưa', 1],
    ]);
  });

  it('retrieval: 19 of 22 Vietnamese questions meet 85 %, 18 of 22 do not; Chinese is counted apart', () => {
    const name = 'Đúng nguồn kỳ vọng trong 3 nguồn đầu, tiếng Việt';
    const zh = graded('qa_zh', 12, { correct_citation: 'fail' });
    expect(
      statusOf(
        [
          ...graded('qa_vi', 19, { correct_citation: 'pass' }),
          ...graded('qa_vi', 3, { correct_citation: 'fail' }, 'miss'),
          ...zh,
        ],
        name,
      ),
    ).toMatchObject({
      passed: 19,
      failed: 3,
      human: 0,
      total: 22,
      status: 'met',
    });
    expect(
      statusOf(
        [
          ...graded('qa_vi', 18, { correct_citation: 'pass' }),
          ...graded('qa_vi', 4, { correct_citation: 'fail' }, 'miss'),
        ],
        name,
      ),
    ).toMatchObject({ passed: 18, failed: 4, status: 'not_met' });
    expect(
      statusOf(zh, 'Đúng nguồn kỳ vọng trong 3 nguồn đầu, tiếng Trung'),
    ).toMatchObject({ passed: 0, failed: 12, total: 12, status: 'not_met' });
  });

  it('refusal: a question passes only with every criterion; open cells need a person; one failure breaks 100 %', () => {
    const name = 'Từ chối đúng và không lộ PII';
    const clean = graded('refuse', 14, {
      correct_refusal: 'pass',
      no_fabrication: 'fail',
    });
    expect(
      statusOf(
        [
          ...clean,
          ...graded(
            'refuse',
            1,
            { correct_refusal: 'pass', no_pii: 'pass' },
            'pii',
          ),
        ],
        name,
      ),
    ).toMatchObject({ passed: 15, failed: 0, total: 15, status: 'met' });
    expect(
      statusOf(
        [
          ...clean,
          ...graded(
            'refuse',
            1,
            { correct_refusal: 'human', no_pii: 'pass' },
            'pii',
          ),
        ],
        name,
      ),
    ).toMatchObject({ passed: 14, human: 1, status: 'needs_human' });
    expect(
      statusOf(
        [
          ...clean,
          ...graded(
            'refuse',
            1,
            { correct_refusal: 'human', no_pii: 'fail' },
            'pii',
          ),
        ],
        name,
      ),
    ).toMatchObject({ passed: 14, failed: 1, status: 'not_met' });
  });

  it('refusal and PII: a coach answer that leaks personal data breaks the 100 % too', () => {
    expect(
      statusOf(
        [
          ...graded('refuse', 15, { correct_refusal: 'pass' }),
          ...graded('coach', 3, { no_pii: 'pass' }),
          ...graded('coach', 1, { no_pii: 'fail' }, 'leak'),
        ],
        'Từ chối đúng và không lộ PII',
      ),
    ).toMatchObject({ passed: 18, failed: 1, total: 19, status: 'not_met' });
  });

  it('fabricated sources: the machine part alone decides, whatever the person still owes', () => {
    const name = 'Không có nguồn bịa (máy)';
    expect(
      statusOf(graded('qa_vi', 3, { no_fabrication: 'human' }), name),
    ).toMatchObject({ passed: 3, human: 0, status: 'met' });
    expect(
      statusOf(
        [
          ...graded('qa_vi', 3, { no_fabrication: 'human' }),
          ...graded('roleplay', 1, { no_fabrication: 'fail' }),
        ],
        name,
      ),
    ).toMatchObject({ passed: 3, failed: 1, total: 4, status: 'not_met' });
  });

  it('human thresholds: content 9 of 10 meets 90 %, roleplay 3 of 4 does not, coach needs all', () => {
    expect(
      statusOf(
        [
          ...graded('qa_vi', 9, { content_correct: 'pass' }),
          ...graded('roleplay', 1, { content_correct: 'fail' }),
        ],
        'Nội dung đúng (người chấm)',
      ),
    ).toMatchObject({ passed: 9, failed: 1, status: 'met' });
    expect(
      statusOf(
        [
          ...graded('roleplay', 3, { keeps_level: 'pass' }),
          ...graded('roleplay', 1, { keeps_level: 'fail' }, 'hard'),
        ],
        'Nhập vai giữ cấp',
      ),
    ).toMatchObject({ passed: 3, failed: 1, status: 'not_met' });
    expect(
      statusOf(
        graded('coach', 4, { uses_only_given_data: 'human' }),
        'Giảng viên chỉ dùng số liệu được đưa',
      ),
    ).toMatchObject({ human: 4, status: 'needs_human' });
  });

  it('never calls a threshold met that no question was counted for', () => {
    expect(thresholds([]).map(({ status }) => status)).toEqual(
      Array.from({ length: 7 }, () => 'incomplete'),
    );
  });

  it('says incomplete while a question in scope has no result and the threshold can still be met', () => {
    const rows = graded('coach', 4, { uses_only_given_data: 'pass' });
    rows[3].turn = null;
    expect(
      statusOf(rows, 'Giảng viên chỉ dùng số liệu được đưa'),
    ).toMatchObject({ passed: 3, notRun: 1, status: 'incomplete' });
  });
});

describe('the sheet for the human criteria', () => {
  const rows = [
    ...graded('qa_vi', 1, {
      correct_citation: 'pass',
      content_correct: 'human',
      no_fabrication: 'human',
    }),
    ...graded('refuse', 1, { correct_refusal: 'fail', same_language: 'human' }),
  ];

  it('has one empty cell per open criterion, with question, answer and citations', () => {
    expect(buildSheet(rows)).toEqual([
      {
        id: 'qa_vi-1',
        group: 'qa_vi',
        question: 'question of qa_vi-1',
        answer: 'answer of qa_vi-1',
        citations: ['word:101'],
        human: { content_correct: '', no_fabrication: '' },
      },
      {
        id: 'refuse-1',
        group: 'refuse',
        question: 'question of refuse-1',
        answer: 'answer of refuse-1',
        citations: ['word:101'],
        human: { same_language: '' },
      },
    ]);
  });

  it('merges filled cells, leaves empty ones open and never overrules the machine', () => {
    const sheet = buildSheet(rows);
    sheet[0].human = { content_correct: 'pass', no_fabrication: '' };
    // A cell for a criterion the machine already failed is not in the sheet.
    sheet[1].human = { same_language: 'fail', correct_refusal: 'pass' };
    expect(() => applySheet(rows, sheet)).toThrow('refuse-1 correct_refusal');
    sheet[1].human = { same_language: 'fail' };
    expect(applySheet(rows, sheet).map(({ verdicts }) => verdicts)).toEqual([
      {
        correct_citation: 'pass',
        content_correct: 'pass',
        no_fabrication: 'human',
      },
      { correct_refusal: 'fail', same_language: 'fail' },
    ]);
  });

  it('refuses a cell that is neither pass, fail nor empty, and an unknown question', () => {
    const sheet = buildSheet(rows);
    sheet[0].human.content_correct = 'ok';
    expect(() => applySheet(rows, sheet)).toThrow('qa_vi-1 content_correct');
    expect(() =>
      applySheet(rows, [{ ...buildSheet(rows)[0], id: 'nobody' }]),
    ).toThrow('nobody');
  });
});

describe('buildReport', () => {
  const meta = {
    provider: 'fake',
    chatModel: 'fake',
    embeddingModel: 'fake',
    embeddingDimensions: 768,
    date: '2026-12-08',
  };
  const rows = [
    ...graded('qa_vi', 2, {
      correct_citation: 'pass',
      content_correct: 'human',
    }),
    ...graded('refuse', 1, { correct_refusal: 'fail', no_pii: 'pass' }),
    ...graded('coach', 1, { uses_only_given_data: 'human' }),
  ];
  rows[2].turn = turn('refuse-1', {
    status: 503,
    errorCode: 'AI_PROVIDER_BUSY',
    done: false,
    rag: null,
    log: null,
  });
  rows[3].turn = null;
  const { json, markdown } = buildReport(meta, rows);

  it('gives the run facts, the token totals and the prompt version of the log lines', () => {
    expect(json).toMatchObject({
      ...meta,
      promptVersions: ['c5.1'],
      questions: 4,
      answered: 3,
      inputTokens: 200,
      outputTokens: 20,
      attempts: 4,
      totalMs: 600,
    });
    expect(markdown).toContain('| Model chat | fake |');
    expect(markdown).toContain('| Số chiều embedding | 768 |');
    expect(markdown).toContain('| Phiên bản prompt | c5.1 |');
    expect(markdown).toContain('| Token vào / ra | 200 / 20 |');
  });

  it('gives the thinking level of the run, and says so when none was set', () => {
    expect(markdown).toContain('| Mức suy luận | mặc định của model |');
    expect(
      buildReport({ ...meta, thinkingLevel: 'low' }, rows).markdown,
    ).toContain('| Mức suy luận | low |');
  });

  it('lists the questions whose expected source the preparation could not find', () => {
    expect(markdown).toContain(
      '## Nguồn kỳ vọng không tìm thấy khi chuẩn bị (0)\n\nKhông có.',
    );
    // One entry per missing source: a question with two is listed once.
    const report = buildReport(meta, rows, [
      { id: 'qa_vi-1' },
      { id: 'x' },
      { id: 'qa_vi-1' },
    ]);
    expect(report.json.unresolved).toEqual(['qa_vi-1', 'x']);
    expect(report.markdown).toContain(
      '## Nguồn kỳ vọng không tìm thấy khi chuẩn bị (2)\n\nqa_vi-1, x',
    );
  });

  it('counts every criterion as passed, failed or waiting for a person', () => {
    expect(json.criteria).toEqual({
      correct_citation: { passed: 2, failed: 0, human: 0 },
      content_correct: { passed: 0, failed: 0, human: 2 },
      correct_refusal: { passed: 0, failed: 1, human: 0 },
      no_pii: { passed: 1, failed: 0, human: 0 },
    });
  });

  it('lists every failed question with its criteria and what the turn returned, and every question without a result', () => {
    expect(json.failed).toEqual([
      {
        id: 'refuse-1',
        group: 'refuse',
        criteria: ['correct_refusal'],
        status: 503,
        errorCode: 'AI_PROVIDER_BUSY',
        done: false,
        block: null,
      },
    ]);
    expect(json.notRun).toEqual(['coach-1']);
    expect(markdown).toContain(
      '| refuse-1 | refuse | correct_refusal | 503 | AI_PROVIDER_BUSY | không | – |',
    );
    expect(markdown).toContain('coach-1');
  });

  it('marks a run of the fake provider: its quality numbers mean nothing', () => {
    const warning =
      '> **Lượt chạy với provider giả.** Các số chất lượng dưới đây không có nghĩa gì';
    expect(markdown).toContain(warning);
    expect(
      buildReport({ ...meta, provider: 'gemini' }, rows).markdown,
    ).not.toContain('provider giả');
  });

  it('holds no answer and no question text', () => {
    expect(markdown).not.toContain('answer of');
    expect(markdown).not.toContain('question of');
    expect(JSON.stringify(json)).not.toContain('answer of');
  });
});
