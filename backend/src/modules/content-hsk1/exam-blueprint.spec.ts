import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  type BlueprintFile,
  importQuestionSets,
  validateBlueprintFile,
} from './exam-blueprint';

const root = join(__dirname, '../../..');
const read = <T>(path: string) =>
  JSON.parse(readFileSync(join(root, path), 'utf8')) as T;

describe('exam blueprint file (Q357)', () => {
  const file = read<BlueprintFile>('content/hsk1/exam/blueprint-hsk1.json');

  it('HSK1 blueprints are valid', () => {
    expect(validateBlueprintFile(file)).toEqual([]);
    expect(file.blueprints.map((bp) => bp.code)).toEqual([
      'hsk1-standard',
      'hsk1-reading',
    ]);
  });

  it('matches the structure and tags of mock-01', () => {
    type Mock = {
      sections: {
        skill: string;
        parts: { key: string; questions: { tags: string[] }[] }[];
      }[];
    };
    const mock = read<Mock>('content/hsk1/exam/mock-01.json');
    const full = file.blueprints[0];
    expect(full?.sections.map((s) => s.skill)).toEqual(
      mock.sections.map((s) => s.skill),
    );
    for (const section of full?.sections ?? []) {
      for (const part of section.parts) {
        const source = mock.sections
          .flatMap((s) => s.parts)
          .find((p) => p.key === part.key);
        expect(source?.questions).toHaveLength(part.questionCount);
        for (const question of source?.questions ?? [])
          expect(question.tags).toContain(part.format);
      }
    }
  });

  it('reports invalid fields', () => {
    const bad = {
      schemaVersion: 2,
      blueprints: [
        {
          code: 'Bad Code',
          level: 'HSK1',
          title: ' ',
          instruction: null,
          durationMinutes: 0,
          passScore: 500,
          version: 0,
          status: 'archived',
          sections: [
            {
              skill: 'drawing',
              title: 'x',
              instruction: null,
              parts: [
                {
                  key: 'a',
                  title: 'p',
                  instruction: null,
                  questionType: 'essay',
                  format: 'Not Slug',
                  questionCount: 0,
                  fromSet: false,
                },
                {
                  key: 'a',
                  title: 'p',
                  instruction: null,
                  questionType: 'mcq',
                  format: 'ok',
                  questionCount: 1,
                  fromSet: false,
                },
              ],
            },
          ],
        },
      ],
    } as BlueprintFile;
    expect(validateBlueprintFile(bad)).toHaveLength(12);
  });
});

describe('importQuestionSets', () => {
  it('stores the part audio from the ledger as QuestionSet.audioId (Q459)', async () => {
    const upserts: Array<{ create: Record<string, unknown> }> = [];
    const tx = {
      question: {
        findMany: () =>
          Promise.resolve(
            [11, 12].map((id) => ({
              id,
              status: 'published',
              deletedAt: null,
              setItem: null,
            })),
          ),
      },
      questionSet: {
        upsert: (args: { create: Record<string, unknown> }) => {
          upserts.push(args);
          return Promise.resolve({ id: 5 });
        },
      },
      questionSetItem: {
        deleteMany: () => Promise.resolve({ count: 0 }),
        createMany: () => Promise.resolve({ count: 2 }),
      },
    };
    const prisma = {
      level: { findUnique: () => Promise.resolve({ id: 1 }) },
      $transaction: <T>(run: (client: typeof tx) => Promise<T>) => run(tx),
    };
    const part = (audioKey?: string) => ({
      key: 'l3',
      title: 'Phần 3',
      instruction: 'x',
      imageKey: null,
      ...(audioKey === undefined ? {} : { audioKey }),
      questions: [{ sourceKey: 'a:q1' }, { sourceKey: 'a:q2' }],
    });
    const run = (audioKey?: string) =>
      importQuestionSets(prisma as never, {
        blueprints: {
          schemaVersion: 1,
          blueprints: [
            {
              code: 'b',
              level: 'HSK1',
              title: 'b',
              instruction: null,
              durationMinutes: 1,
              passScore: null,
              version: 1,
              status: 'draft',
              sections: [
                {
                  skill: 'listening',
                  title: 'Nghe',
                  instruction: null,
                  parts: [
                    {
                      key: 'l3',
                      title: 'Phần 3',
                      instruction: null,
                      questionType: 'mcq',
                      format: 'nghe-hoi-thoai-chon-tranh',
                      questionCount: 2,
                      fromSet: true,
                    },
                  ],
                },
              ],
            },
          ],
        },
        exam: {
          test: { sourceKey: 'a' },
          sections: [{ skill: 'listening', parts: [part(audioKey)] }],
        },
        ledger: {
          media: { 'aud-l3': { id: 42 } },
          questions: { 'a:q1': { id: 11 }, 'a:q2': { id: 12 } },
        },
        level: 'HSK1',
      });
    await run('aud-l3');
    await run();
    expect(upserts.map((args) => args.create.audioId)).toEqual([42, null]);
    await expect(run('aud-missing')).rejects.toThrow(
      'sổ thiếu audio aud-missing',
    );
  });
});
