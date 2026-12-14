import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { composeWordHanViet } from './han-viet';
import { loadHanziInfo } from './hanzi-info-files';
import { parseRadicalForms } from './radical-forms';
import { parseRadicals, parseUnihanCharacters } from './unihan-subset';

const ROOT = join(__dirname, '../../../content/hanzi');
const read = (file: string) => readFileSync(file, 'utf8');

describe('content/hanzi (M3.4d)', () => {
  const info = loadHanziInfo(ROOT, read, (dir) => readdirSync(dir));

  it('has an approved lot row for every HSK character and a name for every radical', () => {
    expect([...info.readings.keys()].sort()).toEqual(
      info.characters.map((row) => row.hanzi).sort(),
    );
    expect(
      info.radicals.filter(
        (radical) => info.radicalNames.get(radical.code)?.length !== 1,
      ),
    ).toEqual([]);
  });

  it.each([
    ['学', 'học'],
    ['习', 'tập'],
    ['你', 'nhĩ'],
    ['好', 'hảo, hiếu'],
    ['行', 'hành, hàng, hạnh'],
    ['重', 'trọng, trùng'],
  ])('%s is %s', (hanzi, readings) => {
    expect(info.readings.get(hanzi)?.join(', ')).toBe(readings);
  });

  it('composes 学习 and leaves 你好 blank: 好 has two readings', () => {
    expect(composeWordHanViet('学习', info.readings)).toBe('học tập');
    expect(composeWordHanViet('你好', info.readings)).toBeNull();
  });

  /** "扌 (thủ) 3": the radical shown for a character. */
  const radicalOf = (hanzi: string) => {
    const code = info.characters.find(
      (row) => row.hanzi === hanzi,
    )!.radicalCode;
    const radical = info.radicals.find((row) => row.code === code)!;
    return `${radical.hanzi} (${info.radicalNames.get(code)![0]}) ${radical.strokeCount}`;
  };

  it.each([
    ['这', '辶 (sước) 3'],
    ['草', '艹 (thảo) 3'],
    ['都', '阝 (ấp) 2'],
    ['院', '阝 (phụ) 2'],
    ['打', '扌 (thủ) 3'],
    ['河', '氵 (thủy) 3'],
    ['你', '亻 (nhân) 2'],
    ['情', '忄 (tâm) 3'],
    ['拿', '手 (thủ) 4'],
    ['想', '心 (tâm) 4'],
    ['建', '廴 (dẫn) 2'],
    ['惰', '忄 (tâm) 3'],
    ['烹', '灬 (hỏa) 4'],
    ['毒', '母 (vô) 5'],
    ['说', '讠 (ngôn) 2'],
    ['也', '乚 (ất) 1'],
    ['医', '匚 (hệ) 2'],
    ['复', '夂 (tuy) 3'],
  ])('shows the radical of %s as it is written in it: %s', (hanzi, radical) => {
    expect(radicalOf(hanzi)).toBe(radical);
  });

  it('never shows 艸, 辵, 邑 or 阜: simplified characters only have 艹, 辶 and 阝', () => {
    const raw = parseUnihanCharacters(
      read(join(ROOT, 'unihan/characters.tsv')),
      parseRadicals(read(join(ROOT, 'unihan/radicals.tsv'))),
    ).filter((row) => ['140', '162', '163', '170'].includes(row.radicalCode));
    expect(raw.length).toBeGreaterThan(190);
    expect(
      new Set(raw.map((row) => `${row.radicalCode} ${radicalOf(row.hanzi)}`)),
    ).toEqual(
      new Set([
        '140 艹 (thảo) 3',
        '162 辶 (sước) 3',
        '163 阝 (ấp) 2',
        '170 阝 (phụ) 2',
      ]),
    );
  });

  it('refuses a character that two lots claim', () => {
    expect(() =>
      loadHanziInfo(ROOT, read, (dir) => [...readdirSync(dir), 'lot-01.tsv']),
    ).toThrow('trùng');
  });
});

describe('radical-forms.tsv', () => {
  const characters = [
    { hanzi: '打', radicalCode: '64' },
    { hanzi: '拿', radicalCode: '64' },
    { hanzi: '河', radicalCode: '85' },
  ];
  const file = (body: string) =>
    [
      '# title: t',
      '# drafter: a',
      '# reviewer: b',
      '# reviewed-at: 2026-12-14',
      `# sha256: ${createHash('sha256').update(body).digest('hex')}`,
      body,
    ].join('\n');

  it('makes one radical row for each form', () => {
    expect(parseRadicalForms(file('64\t扌\t3\t打\n'), characters)).toEqual([
      { code: '64:扌', hanzi: '扌', strokeCount: 3, chars: ['打'] },
    ]);
  });

  it.each([
    ['a character of another radical', '64\t扌\t3\t打河\n', '河'],
    ['a character with two forms', '64\t扌\t3\t打\n64\t手\t4\t打\n', '打'],
    ['a bad stroke count', '64\t扌\t0\t打\n', 'sai định dạng'],
    ['no characters', '64\t扌\t3\t\n', 'sai định dạng'],
  ])('refuses %s', (_, body, message) => {
    expect(() => parseRadicalForms(file(body), characters)).toThrow(message);
  });

  it('refuses rows changed after the review', () => {
    expect(() =>
      parseRadicalForms(
        file('64\t扌\t3\t打\n').replace('打', '拿'),
        characters,
      ),
    ).toThrow('sha256');
  });
});
