import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  importExam,
  playableExam,
  publishExam,
  questionPayload,
  type ExamFile,
  type ExamQuestion,
} from './import-exam';

const question: ExamQuestion = {
  sourceKey: 'hsk30:n20000:q056',
  type: 'fill_blank',
  prompt: '我（ de ）车坏了。',
  imageKey: null,
  options: [],
  answer: { optionId: '' },
  acceptedTexts: ['的'],
  transcript: null,
  explanation: 'x',
  difficulty: 2,
  tags: ['hsk30', 'te-02'],
};

describe('importExam (M4.6b)', () => {
  it('sends fill_blank questions with accepted texts and no options', () => {
    expect(questionPayload(question, 'writing', 7, null)).toMatchObject({
      type: 'fill_blank',
      skill: 'writing',
      answers: {},
      correctAnswer: { acceptedTexts: ['的'] },
    });
  });

  it('refuses a png whose sha256 differs from the manifest, before uploading', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hsk30-import-'));
    writeFileSync(join(dir, 'a.png'), 'not the manifest bytes');
    const calls: string[] = [];
    const ok = (data: unknown) =>
      new Response(JSON.stringify({ success: true, data }), { status: 200 });
    const fetchImpl = (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      return Promise.resolve(
        url.includes('/levels')
          ? ok([{ id: 2, code: 'HSK2' }])
          : ok([{ id: 9, code: 'SRC' }]),
      );
    };
    const file: ExamFile = {
      test: { sourceKey: 'hsk30:n20000' },
      demoTests: [],
      images: [
        { key: 'a', altVi: 'Hình', file: 'a.png', sha256: '0'.repeat(64) },
      ],
      sections: [],
    };
    try {
      await expect(
        importExam(
          {
            apiBaseUrl: 'http://api.test',
            adminToken: 't',
            fetchImpl: fetchImpl as typeof fetch,
          },
          {
            file,
            imagesDir: dir,
            ledgerPath: join(dir, 'ledger.json'),
            dataSourceCode: 'SRC',
            levelCode: 'HSK2',
            dryRun: false,
          },
        ),
      ).rejects.toMatchObject({ code: 'image_sha256_mismatch' });
      expect(calls.some((c) => c.startsWith('POST'))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('importExam with one mp3 per listening question (Q459, Q536)', () => {
  const heard: ExamQuestion = {
    ...question,
    sourceKey: 'hsk1:q0001',
    type: 'mcq',
    options: [{ id: 'opt-a', text: 'A' }],
    answer: { optionId: 'opt-a' },
    acceptedTexts: undefined,
    tags: ['sc-01'],
  };
  const demo = (sourceKey: string, sections: ('listening' | 'reading')[]) => ({
    sourceKey,
    title: sourceKey,
    instruction: '',
    durationMinutes: 1,
    passScore: 60,
    sections,
  });
  const section = (skill: 'listening' | 'reading', q: ExamQuestion) => ({
    skill,
    title: skill,
    instruction: '',
    parts: [
      { key: 'p', title: '', instruction: '', imageKey: null, questions: [q] },
    ],
  });
  const file: ExamFile = {
    test: { sourceKey: 'hsk1:mock-01' },
    demoTests: [
      demo('reading', ['reading']),
      demo('full', ['listening', 'reading']),
    ],
    images: [],
    sections: [
      section('listening', heard),
      section('reading', { ...heard, sourceKey: 'hsk1:q0021' }),
    ],
  };
  let dir: string;
  let calls: { route: string; body: Record<string, unknown> }[];
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'hsk1-heard-'));
    writeFileSync(join(dir, 'q1.mp3'), 'ID3 one');
    calls = [];
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const audio = () => ({
    dir,
    dataSourceCode: 'KOKORO',
    files: {
      'hsk1:q0001': {
        file: 'q1.mp3',
        sha256: createHash('sha256').update('ID3 one').digest('hex'),
      },
    },
  });
  const load = (withAudio: boolean, exam = file) => {
    let next = 100;
    const fetchImpl = (url: string, init?: RequestInit) => {
      const route = `${init?.method ?? 'GET'} ${url.replace('http://api.test', '').replace('/admin/cms', '')}`;
      if (init?.method !== undefined && init.method !== 'GET')
        calls.push({
          route,
          body: (typeof init.body === 'string'
            ? JSON.parse(init.body)
            : {}) as Record<string, unknown>,
        });
      const id = Number(/\/(\d+)/u.exec(route)?.[1] ?? (next += 1));
      const data = route.includes('/levels')
        ? [{ id: 1, code: 'HSK1' }]
        : route.includes('/data-sources')
          ? [
              { id: 7, code: 'IMG' },
              { id: 8, code: 'KOKORO' },
            ]
          : route.includes('/media/')
            ? { media: { id: 55 } }
            : { id, status: 'draft', updatedAt: 'U' };
      return Promise.resolve(
        new Response(JSON.stringify({ success: true, data }), { status: 200 }),
      );
    };
    return importExam(
      {
        apiBaseUrl: 'http://api.test',
        adminToken: 't',
        fetchImpl: fetchImpl as typeof fetch,
      },
      {
        file: playableExam(exam, withAudio),
        imagesDir: dir,
        ledgerPath: join(dir, 'ledger.json'),
        dataSourceCode: 'IMG',
        levelCode: 'HSK1',
        dryRun: false,
        ...(withAudio ? { questionAudio: audio() } : {}),
      },
    );
  };
  const posted = (route: string) =>
    calls.filter((call) => call.route === route).map((call) => call.body);

  it('uploads the mp3 under its own source and puts it on the question', async () => {
    const result = await load(true);
    expect(calls[0].route).toBe('POST /media/ingestions?dataSourceId=8');
    expect(posted('POST /questions').map((body) => body.audioId)).toEqual([
      55,
      null,
    ]);
    expect(Object.keys(result.tests)).toEqual(['reading', 'full']);
  });

  it('leaves out a paper whose listening part cannot be heard', async () => {
    const result = await load(false);
    expect(Object.keys(result.tests)).toEqual(['reading']);
    expect(
      playableExam(
        {
          ...file,
          sections: file.sections.map((s) => ({ ...s, audioKey: 'mp3' })),
        },
        false,
      ).demoTests,
    ).toHaveLength(2);
  });

  it('gives questions loaded before the audio a new revision, once', async () => {
    const before = await load(false);
    calls = [];
    const after = await load(true);
    const id = before.questions['hsk1:q0001'];
    expect(after.questions).toEqual(before.questions);
    expect(posted(`POST /questions/${id}/revisions`)).toEqual([
      expect.objectContaining({ audioId: 55 }),
    ]);
    expect(posted('POST /questions')).toEqual([]);
    calls = [];
    await load(true);
    expect(calls.filter((call) => call.route.startsWith('POST'))).toEqual([]);
  });

  it('still stops when anything else of a loaded question changed', async () => {
    await load(false);
    const changed = { ...heard, prompt: 'khác' };
    await expect(
      load(true, {
        ...file,
        sections: [section('listening', changed), file.sections[1]],
      }),
    ).rejects.toMatchObject({ code: 'question_changed' });
  });

  it('refuses a paper with a listening question that has no file', async () => {
    const other = { ...heard, sourceKey: 'hsk1:q0002' };
    await expect(
      load(true, {
        ...file,
        sections: [section('listening', other), file.sections[1]],
      }),
    ).rejects.toMatchObject({ code: 'question_audio_missing' });
    expect(calls).toEqual([]);
  });
});

describe('publishExam (M4.6)', () => {
  const file: ExamFile = {
    test: { sourceKey: 't' },
    demoTests: [
      {
        sourceKey: 't:de',
        title: 'Đề',
        instruction: '',
        durationMinutes: 1,
        passScore: 60,
        sections: ['writing'],
      },
    ],
    images: [],
    sections: [
      {
        skill: 'writing',
        title: 'Viết',
        instruction: '',
        parts: [
          {
            key: 'p',
            title: '',
            instruction: '',
            imageKey: null,
            questions: [
              question,
              { ...question, sourceKey: 'k2' },
              { ...question, sourceKey: 'k3' },
            ],
          },
        ],
      },
    ],
  };
  const run = async (
    statuses: Record<number, string>,
    testStatus: string,
    options: {
      file?: ExamFile;
      dataSourceCode?: string;
      decision?: string;
    } = {},
  ) => {
    const dir = mkdtempSync(join(tmpdir(), 'hsk30-publish-'));
    const ledgerPath = join(dir, 'ledger.json');
    const entry = (id: number) => ({ id, payloadSha256: '' });
    writeFileSync(
      ledgerPath,
      JSON.stringify({
        media: {},
        questions: {
          [question.sourceKey]: entry(1),
          k2: entry(2),
          k3: entry(3),
        },
        tests: { 't:de': { id: 9 } },
      }),
    );
    const calls: string[] = [];
    const fetchImpl = (url: string, init?: RequestInit) => {
      const path = url.replace('http://api.test/admin/cms', '');
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? init.body : '';
      if (method === 'POST') calls.push(`${path} ${body}`.trim());
      const id = Number(/(\d+)/u.exec(path)?.[1]);
      const data = path.startsWith('/tests')
        ? { id, status: testStatus, updatedAt: 'U' }
        : {
            id,
            status: statuses[id],
            // Newest first; question 2 was approved by an interrupted run.
            revisions: [
              {
                id: id * 10,
                reviews: options.decision
                  ? [{ decision: options.decision }]
                  : id === 2
                    ? [{ decision: 'approved' }]
                    : [],
              },
            ],
          };
      return Promise.resolve(
        new Response(JSON.stringify({ success: true, data }), { status: 200 }),
      );
    };
    try {
      const result = await publishExam(
        {
          apiBaseUrl: 'http://api.test',
          adminToken: 't',
          fetchImpl: fetchImpl as typeof fetch,
        },
        {
          file: options.file ?? { ...file, review: { status: 'approved' } },
          ledgerPath,
          dataSourceCode: options.dataSourceCode ?? 'OTHER',
        },
      );
      return { result, calls };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it('approves and publishes each draft question, then the test; leaves published ones alone', async () => {
    const { result, calls } = await run(
      { 1: 'draft', 2: 'draft', 3: 'published' },
      'draft',
    );
    expect(calls).toEqual([
      '/questions/1/revisions/10/reviews {"decision":"approved"}',
      '/questions/1/revisions/10/publish {}',
      '/questions/2/revisions/20/publish {}',
      '/tests/9/publish {"expectedUpdatedAt":"U"}',
    ]);
    expect(result).toEqual({ questions: 2, tests: 1 });
  });

  it('does nothing on a second run', async () => {
    const { result, calls } = await run(
      { 1: 'published', 2: 'published', 3: 'published' },
      'published',
    );
    expect(calls).toEqual([]);
    expect(result).toEqual({ questions: 0, tests: 0 });
  });

  it('stops on an archived question instead of publishing the test without it', async () => {
    await expect(
      run({ 1: 'archived', 2: 'draft', 3: 'draft' }, 'draft'),
    ).rejects.toMatchObject({ code: 'question_not_publishable' });
  });

  it('stops on an archived test', async () => {
    await expect(
      run({ 1: 'published', 2: 'published', 3: 'published' }, 'archived'),
    ).rejects.toMatchObject({ code: 'test_not_publishable' });
  });

  it('keeps a decision that asks for changes', async () => {
    await expect(
      run({ 1: 'draft', 2: 'draft', 3: 'draft' }, 'draft', {
        decision: 'changes_requested',
      }),
    ).rejects.toMatchObject({ code: 'question_changes_requested' });
  });

  it('leaves the questions of a section outside the paper as drafts (mock-01: listening without audio)', async () => {
    const reading = { ...file.sections[0], skill: 'reading' as const };
    const part = file.sections[0].parts[0];
    const split: ExamFile = {
      ...file,
      review: { status: 'approved' },
      sections: [
        {
          ...file.sections[0],
          parts: [{ ...part, questions: part.questions.slice(0, 1) }],
        },
        {
          ...reading,
          parts: [{ ...part, questions: part.questions.slice(1) }],
        },
      ],
    };
    const { calls } = await run(
      { 1: 'draft', 2: 'draft', 3: 'draft' },
      'draft',
      {
        file: split,
      },
    );
    expect(calls.filter((call) => call.startsWith('/questions'))).toEqual([
      '/questions/1/revisions/10/reviews {"decision":"approved"}',
      '/questions/1/revisions/10/publish {}',
    ]);
  });

  it('publishes only an approved file; the HSK 3.0 sample papers are approved by Q371', async () => {
    const drafts = { 1: 'draft', 2: 'draft', 3: 'draft' };
    for (const unapproved of [file, { ...file, review: { status: 'pending' } }])
      await expect(
        run(drafts, 'draft', { file: unapproved }),
      ).rejects.toMatchObject({ code: 'file_not_approved' });
    const { result } = await run(drafts, 'draft', {
      file,
      dataSourceCode: 'HSK30_EXAM_SAMPLE_V1',
    });
    expect(result).toEqual({ questions: 3, tests: 1 });
  });
});
