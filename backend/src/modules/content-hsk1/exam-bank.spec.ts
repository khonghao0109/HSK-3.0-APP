import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { BlueprintFile } from './exam-blueprint';
import {
  annotationIssues,
  type BankFile,
  type BankQuestion,
  validateBankFiles,
} from './exam-bank';
import { loadMeaningLexicon } from './meaning-batch';

const root = join(__dirname, '../../..');
const read = <T>(name: string) =>
  JSON.parse(readFileSync(join(root, 'content/hsk1/exam', name), 'utf8')) as T;
const syllables = loadMeaningLexicon(root, 'HSK1').syllables;
const blueprints = read<BlueprintFile>('blueprint-hsk1.json');

describe('exam question files (Q357)', () => {
  it('mock-01 and both reading banks are valid together', () => {
    const files = [
      'mock-01.json',
      'bank-reading-01.json',
      'bank-reading-02.json',
    ].map((path) => ({
      path,
      file: read<BankFile>(path),
    }));
    expect(validateBankFiles(files, blueprints, syllables)).toEqual([]);
    const byPart = (file: BankFile | undefined) => {
      const counts: Record<string, number> = {};
      for (const part of file?.sections[0]?.parts ?? []) {
        const key = part.blueprintPart ?? part.key;
        counts[key] = (counts[key] ?? 0) + part.questions.length;
      }
      return counts;
    };
    expect(byPart(files[1]?.file)).toEqual({ r2: 15, r3: 15, r4: 15 });
    expect(byPart(files[2]?.file)).toEqual({ r2: 20, r3: 20, r4: 24 });
  });

  it('checks pinyin syllables against Han characters', () => {
    expect(
      annotationIssues('我很（ ）喝茶。 (Wǒ hěn ( ) hē chá.)', syllables),
    ).toEqual([]);
    expect(
      annotationIssues(
        '小雨买了什么？ (Xiǎoyǔ mǎi le shénme?) ★ 书 (shū)',
        syllables,
      ),
    ).toEqual([]);
    expect(annotationIssues('我喝茶。 (Wǒ hē.)', syllables)).toHaveLength(1);
    expect(annotationIssues('我喝茶。', syllables)).toEqual([
      'thiếu pinyin trong ngoặc',
    ]);
  });

  it('flags broken sets, wrong tags and duplicates', () => {
    const q = (key: string, answer: string, extra = {}): BankQuestion => ({
      sourceKey: `t:${key}`,
      type: 'mcq',
      prompt: `我在喝茶${key.length}。 (Wǒ zài hē chá.)`.replace(/\d/u, ''),
      options: ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({
        id: `opt-${id}`,
        text: '茶 (chá)',
      })),
      answer: { optionId: `opt-${answer}` },
      explanation: 'x',
      difficulty: 2,
      tags: ['doc-ghep-cau'],
      ...extra,
    });
    const file: BankFile = {
      test: { sourceKey: 't:x' },
      sections: [
        {
          skill: 'reading',
          parts: [
            {
              key: 's1',
              blueprintPart: 'r2',
              questions: [
                q('q1', 'a'),
                q('q2', 'a'),
                q('q3', 'b', { tags: ['khac'] }),
                q('q4', 'c'),
              ],
            },
          ],
        },
      ],
    };
    const codes = validateBankFiles(
      [{ path: 'x', file }],
      blueprints,
      syllables,
    ).map((issue) => issue.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        'prompt_duplicate',
        'format_tag_missing',
        // #15: câu đúng tag blueprint nhưng thiếu mã dạng câu.
        'form_tag_missing',
        'set_size',
        'set_answer_reused',
        'set_extra_option',
      ]),
    );
  });

  // Q370: bộ của đề nhập từ nguồn chính thức (tag `hsk30`) giữ đúng số phương án.
  it('accepts an imported hsk30 pool with no spare option, still rejects an ordinary one', () => {
    const fivePool = (tags: readonly string[]): BankFile => ({
      test: { sourceKey: 't:pool5' },
      sections: [
        {
          skill: 'reading',
          parts: [
            {
              key: 'p1',
              blueprintPart: 'r3',
              questions: ['a', 'b', 'c', 'd', 'e'].map((answer, index) => ({
                sourceKey: `t:pool5-${tags.length}-${answer}`,
                type: 'mcq',
                prompt: `${'我你他她们'[index]}好。 (hǎo.)`,
                options: ['a', 'b', 'c', 'd', 'e'].map((id) => ({
                  id: `opt-${id}`,
                  text: '茶 (chá)',
                })),
                answer: { optionId: `opt-${answer}` },
                explanation: 'x',
                difficulty: 2,
                tags: ['chon-tu-dien', ...tags],
              })),
            },
          ],
        },
      ],
    });
    const codesOf = (file: BankFile) =>
      validateBankFiles([{ path: 'x', file }], blueprints, syllables).map(
        (issue) => issue.code,
      );
    expect(codesOf(fivePool(['hsk30']))).not.toContain('set_extra_option');
    expect(codesOf(fivePool([]))).toContain('set_extra_option');
  });

  // r1/l3: bộ "chọn tranh" phải trỏ tới ảnh ghép có đủ ô cho mọi phương án.
  it('checks the picture of a picture-choice set', () => {
    const r1 = (
      imageKey: string | undefined,
      images: BankFile['images'],
    ): BankFile => ({
      test: { sourceKey: 't:r1' },
      images,
      sections: [
        {
          skill: 'reading',
          parts: [
            {
              key: 'r1',
              imageKey,
              questions: ['a', 'b', 'c', 'd', 'e'].map((answer, index) => ({
                sourceKey: `t:r1-${answer}`,
                type: 'mcq',
                prompt: `${'我你他她们'[index]}好。 (hǎo.)`,
                options: ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({
                  id: `opt-${id}`,
                  text: id.toUpperCase(),
                })),
                answer: { optionId: `opt-${answer}` },
                explanation: 'x',
                difficulty: 2,
                tags: ['doc-chon-tranh', 'pm-02'],
              })),
            },
          ],
        },
      ],
    });
    const panels = (count: number) =>
      Array.from({ length: count }, (_, i) => ({ label: 'ABCDEF'[i] ?? '' }));
    const codesOf = (file: BankFile) =>
      validateBankFiles([{ path: 'x', file }], blueprints, syllables).map(
        (issue) => issue.code,
      );
    expect(codesOf(r1('img', [{ key: 'img', panels: panels(6) }]))).toEqual([]);
    expect(codesOf(r1(undefined, []))).toEqual(['set_image_missing']);
    expect(codesOf(r1('khac', [{ key: 'img', panels: panels(6) }]))).toEqual([
      'set_image_missing',
    ]);
    expect(codesOf(r1('img', [{ key: 'img', panels: panels(5) }]))).toEqual([
      'set_image_panels_mismatch',
    ]);
  });
});
