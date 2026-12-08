import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { mergeEvalCli, runEvalCli, writeReport } from './cli';
import type { SheetRow } from './report';

const questions = [
  {
    id: 'vi-01',
    group: 'qa_vi',
    language: 'vi',
    question: 'Chữ 喜欢?',
    grading: ['correct_citation', 'content_correct'],
  },
  {
    id: 'vi-02',
    group: 'qa_vi',
    language: 'vi',
    question: 'Cửa hàng?',
    grading: ['correct_citation'],
  },
];
const result = {
  id: 'vi-01',
  path: 'backend',
  status: 200,
  errorCode: null,
  done: true,
  answer: 'thích',
  citations: ['word:101'],
  outOfCurriculum: false,
  refused: false,
  actionIds: null,
  ragPayload: '{}',
  rag: {
    sourceKeys: ['word:101'],
    attempts: 1,
    inputTokens: 900,
    outputTokens: 40,
  },
  log: {
    block: 'valid',
    droppedSources: 0,
    droppedActions: 0,
    promptVersion: 'c5.1',
  },
  firstTextMs: 5,
  totalMs: 9,
  at: '2026-12-08T10:00:00.000Z',
};

function runDirectory() {
  const out = mkdtempSync(join(tmpdir(), 'eval-cli-'));
  const file = (name: string, value: unknown) => {
    writeFileSync(
      join(out, name),
      typeof value === 'string' ? value : JSON.stringify(value),
    );
    return join(out, name);
  };
  file('results.jsonl', `${JSON.stringify(result)}\n`);
  file('meta.json', {
    provider: 'fake',
    chatModel: 'fake',
    embeddingModel: 'fake',
    embeddingDimensions: 768,
    date: '2026-12-08',
  });
  const paths = {
    out,
    questions: file('questions.json', { questions }),
    fixture: file('fixture.json', {
      accounts: [],
      turns: {},
      expected: { 'vi-01': ['word:101'], 'vi-02': [] },
      unresolved: [],
    }),
  };
  const read = (name: string) => readFileSync(join(out, name), 'utf8');
  return { ...paths, file, read };
}

describe('the report files of a run directory', () => {
  it('writes report.md, report.json and the sheet from results.jsonl; a question without a result is "not run"', () => {
    const run = runDirectory();
    writeReport(run);
    const report = JSON.parse(run.read('report.json')) as {
      criteria: unknown;
      notRun: unknown;
    };
    expect(report.criteria).toEqual({
      correct_citation: { passed: 1, failed: 0, human: 0 },
      content_correct: { passed: 0, failed: 0, human: 1 },
    });
    expect(report.notRun).toEqual(['vi-02']);
    expect(run.read('report.md')).toContain('| content_correct | 0 | 0 | 1 |');
    expect(JSON.parse(run.read('sheet.json'))).toEqual([
      {
        id: 'vi-01',
        group: 'qa_vi',
        question: 'Chữ 喜欢?',
        answer: 'thích',
        citations: ['word:101'],
        human: { content_correct: '' },
      },
    ]);
  });

  it('lists the expected sources the preparation could not find', () => {
    const run = runDirectory();
    run.file('fixture.json', {
      accounts: [],
      turns: {},
      expected: { 'vi-01': ['word:101'], 'vi-02': [] },
      unresolved: [{ id: 'vi-02', source: { type: 'word', hanzi: '商店' } }],
    });
    writeReport(run);
    expect(run.read('report.md')).toContain(
      '## Nguồn kỳ vọng không tìm thấy khi chuẩn bị (1)\n\nvi-02',
    );
  });

  it('reads results.jsonl without the line a kill cut off', () => {
    const run = runDirectory();
    run.file('results.jsonl', `${JSON.stringify(result)}\n{"id":"vi-02","pa`);
    writeReport(run);
    expect(
      (JSON.parse(run.read('report.json')) as { notRun: unknown }).notRun,
    ).toEqual(['vi-02']);
  });

  it('merges a filled sheet into the report and leaves the sheet alone', () => {
    const run = runDirectory();
    writeReport(run);
    const sheet = JSON.parse(run.read('sheet.json')) as SheetRow[];
    sheet[0].human.content_correct = 'fail';
    const filled = run.file('filled.json', sheet);
    expect(
      mergeEvalCli(
        [
          '--out',
          run.out,
          '--questions',
          run.questions,
          '--fixture',
          run.fixture,
          '--sheet',
          filled,
        ],
        { out: () => undefined, err: () => undefined },
      ),
    ).toBe(0);
    expect(run.read('report.md')).toContain('| content_correct | 0 | 1 | 0 |');
    expect(run.read('report.md')).toContain(
      '| vi-01 | qa_vi | content_correct | 200 |',
    );
    expect(JSON.parse(run.read('sheet.json'))).toEqual([
      expect.objectContaining({ human: { content_correct: '' } }),
    ]);
  });

  it('answers a bad sheet with exit code 1 and the cell, and writes nothing', () => {
    const run = runDirectory();
    writeReport(run);
    const before = run.read('report.md');
    const errors: string[] = [];
    const filled = run.file('filled.json', [
      { id: 'vi-01', human: { content_correct: 'maybe' } },
    ]);
    expect(
      mergeEvalCli(
        [
          '--out',
          run.out,
          '--questions',
          run.questions,
          '--fixture',
          run.fixture,
          '--sheet',
          filled,
        ],
        { out: () => undefined, err: (line) => errors.push(line) },
      ),
    ).toBe(1);
    expect(errors).toEqual(['Bad cell in the sheet: vi-01 content_correct']);
    expect(run.read('report.md')).toBe(before);
  });
});

it('scripts the fake provider only for texts that are questions of the committed set', () => {
  const read = (name: string) =>
    JSON.parse(
      readFileSync(join(__dirname, '../../eval', name), 'utf8'),
    ) as object;
  const set = read('questions.json') as { questions: { question: string }[] };
  const texts = set.questions.map(({ question }) => question);
  const scripted = Object.keys(read('fake-script.json'));
  expect(scripted).toHaveLength(16);
  expect(scripted.filter((text) => !texts.includes(text))).toEqual([]);
});

describe('eval:run', () => {
  const env = {
    EVAL_ACCOUNT_PASSWORD: 'test-password',
    AI_RAG_SHARED_SECRET: 'test-secret',
    AI_CHAT_THINKING_LEVEL: 'low',
  };
  const args = (run: { out: string; questions: string; fixture: string }) => [
    ...['--out', run.out, '--questions', run.questions],
    ...['--fixture', run.fixture, '--rag-log', join(run.out, 'rag.log')],
  ];
  beforeEach(() => jest.spyOn(console, 'error').mockImplementation());
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['https://api.example.com/api/v1', 'http://127.0.0.1:1'],
    ['http://127.0.0.1:1/api/v1', 'https://rag.example.com'],
  ])(
    'refuses a backend or rag-api that is not on this machine: %s %s',
    async (backend, rag) => {
      const run = runDirectory();
      const send = jest.spyOn(globalThis, 'fetch');
      expect(
        await runEvalCli(
          [...args(run), '--backend-url', backend, '--rag-url', rag],
          env,
        ),
      ).toBe(1);
      expect(send).not.toHaveBeenCalled();
      expect(console.error).toHaveBeenCalledWith(
        '--backend-url and --rag-url must be on 127.0.0.1, localhost or [::1]',
      );
    },
  );

  it('records the thinking level of the run in meta.json', async () => {
    const run = runDirectory();
    run.file('results.jsonl', '');
    run.file('questions.json', { questions: [] });
    const local = ['http://127.0.0.1:1/api/v1', 'http://localhost:1'];
    expect(
      await runEvalCli(
        [...args(run), '--backend-url', local[0], '--rag-url', local[1]],
        env,
      ),
    ).toBe(0);
    // meta.json of the directory is kept; a new directory gets the level.
    const fresh = { ...run, out: mkdtempSync(join(tmpdir(), 'eval-cli-')) };
    jest.spyOn(console, 'log').mockImplementation();
    await runEvalCli(
      [...args(fresh), '--backend-url', local[0], '--rag-url', local[1]],
      env,
    );
    expect(
      JSON.parse(readFileSync(join(fresh.out, 'meta.json'), 'utf8')),
    ).toMatchObject({ provider: 'fake', thinkingLevel: 'low' });
  });
});
