import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  buildLoadSteps,
  DemoLoadError,
  incompleteReason,
  type LoadLedger,
  type LoadStep,
  runLoadSteps,
  skippedParts,
  stepFingerprint,
} from './demo-load';

const options = {
  seeddataRoot: '/seed',
  workDir: '/work',
  hasFile: (path: string) =>
    path.endsWith('HSK4/bai_khoa.vi-overlay.json') ||
    path.endsWith('HSK5/bai_khoa.vi-overlay.json'),
  meaningBatches: [
    'content/hsk1/meanings/batch-01.json',
    'content/hsk2/meanings/batch-01.json',
  ],
  examBanks: ['content/hsk1/exam/bank-reading-01.json'],
  pilotLessons: Array.from(
    { length: 25 },
    (_, i) =>
      `content/pilot/hsk1/lesson-${String(i + 1).padStart(2, '0')}.json`,
  ),
  imagesRoot: '/images',
};

describe('buildLoadSteps (CONTENT-CLOSE)', () => {
  const steps = buildLoadSteps(options);
  const keys = steps.map((step) => step.key);

  it('keeps the order: each textbook grade, its audio, meanings, exams', () => {
    expect(keys.slice(0, 3)).toEqual([
      'textbook:g1',
      'textbook-audio:g1',
      'key-text-audio:g1',
    ]);
    expect(keys.filter((key) => key.endsWith(':g6'))).toEqual([
      'textbook:g6',
      'textbook-audio:g6',
    ]);
    const at = (key: string) => keys.indexOf(key);
    expect(at('textbook-audio:g6')).toBeLessThan(
      at('meanings:hsk1/meanings/batch-01.json'),
    );
    expect(at('meanings:hsk2/meanings/batch-01.json')).toBeLessThan(
      at('exam-convert'),
    );
    expect(at('exam-convert')).toBeLessThan(at('exam:hsk1-De01'));
    expect(
      keys.filter((key) => /^exam:hsk[123]-De0[1-6]$/u.test(key)),
    ).toHaveLength(18);
    expect(at('exam:bank-reading-01')).toBeGreaterThan(at('exam:hsk3-De06'));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('passes the overlay to the import and the audio of grades that have one', () => {
    const args = (key: string) =>
      steps.find((step) => step.key === key)?.args.join(' ') ?? '';
    for (const key of ['textbook:g4', 'textbook-audio:g4', 'key-text-audio:g4'])
      expect(args(key)).toContain(
        '--overlay /seed/TuVung_nguphap_baikhoa/HSK4/bai_khoa.vi-overlay.json',
      );
    expect(args('textbook:g3')).not.toContain('--overlay');
    for (const key of ['textbook:g6', 'textbook-audio:g6'])
      expect(args(key)).toContain(
        '--overlay content/textbook/hsk2-grade-6.overlay.json',
      );
    expect(args('textbook:g1')).toContain('--publish');
    expect(args('exam:hsk2-De03')).toContain(
      '--level HSK2 --data-source HSK30_EXAM_SAMPLE_V1 --publish',
    );
  });

  it('leaves out the seeddata sample papers on request', () => {
    const kept = buildLoadSteps({ ...options, sampleExams: false }).map(
      (step) => step.key,
    );
    expect(kept.filter((key) => /exam/u.test(key))).toEqual([
      'exam:mock-01',
      'exam:bank-reading-01',
    ]);
    expect(kept).toContain('textbook-audio:g6');
  });

  it('selects steps by group', () => {
    expect(
      buildLoadSteps({ ...options, only: ['meanings'] }).map((s) => s.group),
    ).toEqual(['meanings', 'meanings']);

    expect(() => buildLoadSteps({ ...options, only: ['xyz'] })).toThrow(
      DemoLoadError,
    );
  });
});

describe('HSK1 topic course and dictionary extras (TN.1)', () => {
  const keysOf = (only?: string[], more = {}) =>
    buildLoadSteps({ ...options, ...more, only }).map((step) => step.key);

  it('loads the 25 lessons, HSK1 meanings, pictures, mock-01 and grammar, the last lesson as a draft', () => {
    const steps = buildLoadSteps({ ...options, only: ['hsk1-topic'] });
    const keys = steps.map((step) => step.key);
    expect(keys.filter((key) => key.startsWith('hsk1-topic:'))).toHaveLength(
      25,
    );
    expect(keys.filter((key) => !key.startsWith('hsk1-topic:'))).toEqual([
      'meanings:hsk1/meanings/batch-01.json',
      'lesson-images:01',
      'exam:mock-01',
      'grammar',
    ]);
    const args = (key: string) =>
      steps.find((step) => step.key === key)?.args.join(' ') ?? '';
    expect(args('hsk1-topic:lesson-24')).toMatch(/--publish$/u);
    expect(args('hsk1-topic:lesson-25')).toMatch(/--publish-parts$/u);
    expect(args('lesson-images:01')).toContain('--images /images/raw');
    expect(args('exam:mock-01')).toContain('--images /images --ledger');
  });

  it('loads a part shared by two groups once, pictures after the lesson, grammar after every exam', () => {
    const keys = keysOf();
    expect(new Set(keys).size).toBe(keys.length);
    const at = (key: string) => keys.indexOf(key);
    expect(at('lesson-images:01')).toBeGreaterThan(at('hsk1-topic:lesson-01'));
    expect(at('grammar')).toBeGreaterThan(at('exam:bank-reading-01'));
    expect(at('grammar')).toBeGreaterThan(at('exam:mock-01'));
  });

  it('skips what needs pictures without --images-root and says so', () => {
    const more = { imagesRoot: undefined };
    const keys = keysOf(undefined, more);
    expect(keys).not.toContain('lesson-images:01');
    expect(keys).not.toContain('exam:mock-01');
    expect(keys).toContain('hsk1-topic:lesson-25');
    expect(
      skippedParts({ ...options, ...more, kokoroRoot: '/kokoro' }),
    ).toEqual(['ảnh Bài 1 và đề mock-01 (cần --images-root)']);
    expect(
      skippedParts({
        ...options,
        ...more,
        kokoroRoot: '/kokoro',
        only: ['kokoro-audio'],
      }),
    ).toEqual(['ảnh Bài 1 và đề mock-01 (cần --images-root)']);
  });

  it('runs Hán Việt and measure words last, after every step that creates words', () => {
    const keys = keysOf();
    expect(keys.slice(-2)).toEqual([
      'dictionary:hanzi-info',
      'dictionary:measure-words',
    ]);
    expect(keysOf(['dictionary-extras'])).toEqual(keys.slice(-2));
  });

  it('adds the Kokoro audio when its folder is given: questions of mock-01 and words without a recording (Q536)', () => {
    const steps = buildLoadSteps({
      ...options,
      kokoroRoot: '/kokoro',
      only: ['kokoro-audio'],
    });
    expect(steps.map((step) => step.key)).toEqual([
      'exam:mock-01',
      'kokoro-audio:hsk1-words',
    ]);
    const [exam, words] = steps.map((step) => step.args.join(' '));
    expect(exam).toContain(
      '--question-audio content/hsk1/audio/kokoro-mock-01-listening.json --audio-dir /kokoro/kokoro-mock-01-listening',
    );
    expect(words).toContain(
      '--manifest content/hsk1/audio/kokoro-hsk1-words.json --audio-dir /kokoro/kokoro-hsk1-words',
    );
    const keys = keysOf(undefined, { kokoroRoot: '/kokoro' });
    expect(keys.indexOf('kokoro-audio:hsk1-words')).toBeGreaterThan(
      keys.indexOf('hsk1-topic:lesson-25'),
    );
    expect(keys.filter((key) => key === 'exam:mock-01')).toHaveLength(1);
  });

  it('loads mock-01 without its listening questions when there is no Kokoro folder, and says so', () => {
    const exam = buildLoadSteps(options).find(
      (step) => step.key === 'exam:mock-01',
    );
    expect(exam?.args).not.toContain('--question-audio');
    expect(keysOf()).not.toContain('kokoro-audio:hsk1-words');
    const missing = 'audio Kokoro và đề mock-01 đủ 40 câu (cần --kokoro-root)';
    expect(skippedParts(options)).toEqual([missing]);
    expect(skippedParts({ ...options, only: ['kokoro-audio'] })).toEqual([
      missing,
    ]);
    expect(skippedParts({ ...options, only: ['meanings'] })).toEqual([]);
    expect(skippedParts({ ...options, kokoroRoot: '/kokoro' })).toEqual([]);
  });

  it('reloads grammar and question links on every run, also with the exams alone', () => {
    expect(keysOf(['exams'])).toContain('grammar');
    expect(
      buildLoadSteps(options).find((step) => step.key === 'grammar')?.always,
    ).toBe(true);
  });
});

describe('stepFingerprint', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'hsk-fp-'));
  });
  afterEach(() => rmSync(dir, { recursive: true }));

  it('changes when a seeddata file that the step reads changes, not when another does', () => {
    const textbook = join(dir, 'TuVung_nguphap_baikhoa');
    const write = (path: string, text: string, time: number) => {
      const file = join(textbook, path);
      mkdirSync(join(file, '..'), { recursive: true });
      writeFileSync(file, text);
      utimesSync(file, time, time);
    };
    for (const grade of [1, 2]) {
      write(`HSK${grade}_TuVung/HSK${grade}_TuVung.json`, '[]', 1000);
      write(`HSK${grade}_TuVung/audio/a.mp3`, 'a', 1000);
      write(`HSK${grade}/HSK${grade}_data.json`, '[]', 1000);
      write(`HSK${grade}/audio/b.mp3`, 'b', 1000);
    }
    const prints = () =>
      Object.fromEntries(
        buildLoadSteps({ ...options, seeddataRoot: dir })
          .filter((step) => /:g[12]$/u.test(step.key))
          .map((step) => [step.key, stepFingerprint(step, '/backend')]),
      );
    const changed = (before: Record<string, string>) => {
      const after = prints();
      return Object.keys(after).filter((key) => after[key] !== before[key]);
    };
    let before = prints();
    expect(changed(before)).toEqual([]);
    write('HSK1_TuVung/HSK1_TuVung.json', '[{}]', 1000);
    expect(changed(before)).toEqual(['textbook:g1', 'textbook-audio:g1']);
    before = prints();
    write('HSK2/audio/b.mp3', 'c', 2000);
    expect(changed(before)).toEqual(['key-text-audio:g2']);
    before = prints();
    write('HSK1_TuVung/audio/new.mp3', 'n', 1000);
    expect(changed(before)).toEqual(['textbook-audio:g1']);
  });
});

describe('runLoadSteps', () => {
  const steps: LoadStep[] = [
    { key: 'a', group: 'textbook' as const, script: 'a.ts', args: ['1'] },
    { key: 'b', group: 'meanings' as const, script: 'b.ts', args: [] },
    { key: 'c', group: 'exams' as const, script: 'c.ts', args: [] },
  ];
  const environment = 'http://api|db';
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'hsk-load-'));
  });
  afterEach(() => rmSync(dir, { recursive: true }));
  const run = async (
    codes: Record<string, number>,
    env = environment,
    more: { summaries?: Record<string, unknown>; inputs?: string } = {},
  ) => {
    const ran: string[] = [];
    const ledgerPath = join(dir, 'ledger.json');
    const ok = await runLoadSteps(steps, {
      ledgerPath,
      environment: env,
      execute: (step) => {
        ran.push(step.key);
        return Promise.resolve({
          code: codes[step.key] ?? 0,
          summary: more.summaries?.[step.key] ?? null,
        });
      },
      fingerprint: (step) => `${step.key}${more.inputs ?? ''}`,
      log: () => undefined,
    });
    const ledger = JSON.parse(readFileSync(ledgerPath, 'utf8')) as LoadLedger;
    return { ok, ran, ledger };
  };

  it('stops at a failing step and goes on from it on the next run', async () => {
    const first = await run({ b: 1 });
    expect(first).toMatchObject({
      ok: { failed: 'b', incomplete: [] },
      ran: ['a', 'b'],
    });
    expect(first.ledger.steps.a?.status).toBe('done');
    expect(first.ledger.steps.b).toMatchObject({ status: 'failed', code: 1 });
    const second = await run({});
    expect(second).toMatchObject({
      ok: { failed: null, incomplete: [] },
      ran: ['b', 'c'],
    });
    expect(second.ledger.steps.b?.runs).toBe(2);
    expect((await run({})).ran).toEqual([]);
  });

  it('runs a step again when its inputs changed', async () => {
    await run({});
    expect((await run({}, environment, { inputs: 'v2' })).ran).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('always runs a step that depends on what other steps put in the database', async () => {
    steps[2] = { ...steps[2], always: true };
    await run({});
    expect((await run({})).ran).toEqual(['c']);
    steps[2] = { ...steps[2], always: false };
  });

  it('goes on after a step that left something out, reports it and runs it again', async () => {
    const partial = { summaries: { a: { blockedDraftWords: 1 } } };
    const first = await run({}, environment, partial);
    expect(first.ran).toEqual(['a', 'b', 'c']);
    expect(first.ok).toEqual({
      failed: null,
      incomplete: ['a: blockedDraftWords=1'],
    });
    expect(first.ledger.steps.a?.status).toBe('incomplete');
    expect(await run({})).toMatchObject({
      ran: ['a'],
      ok: { failed: null, incomplete: [] },
    });
  });

  it('reads what a step left out from its summary', () => {
    expect(incompleteReason(null)).toBeNull();
    expect(
      incompleteReason({
        skippedLessons: [],
        totals: { attached: 9, missing: 0, invalid: 0, wordNotFound: 0 },
      }),
    ).toBeNull();
    expect(
      incompleteReason({
        skippedLessons: [7],
        totals: { missing: 2, invalid: 0, blockNotFound: 1 },
      }),
    ).toBe('skippedLessons=1, missing=2, blockNotFound=1');
  });

  it('refuses the ledger of another API or database', async () => {
    await run({});
    await expect(run({}, 'http://other|db')).rejects.toMatchObject({
      code: 'ledger_environment_mismatch',
    });
  });
});
