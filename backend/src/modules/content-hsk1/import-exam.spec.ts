import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  importExam,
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
