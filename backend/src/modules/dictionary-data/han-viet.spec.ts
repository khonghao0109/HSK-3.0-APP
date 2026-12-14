import { createHash } from 'node:crypto';

import {
  composeWordHanViet,
  formatHanVietLot,
  parseHanVietLot,
} from './han-viet';

const meta = {
  title: 'Lô thử',
  drafter: 'agent soạn',
  reviewer: 'agent duyệt',
  reviewedAt: '2026-12-12',
};
const lot = formatHanVietLot(meta, [
  ['学', ['học']],
  ['好', ['hảo', 'hiếu']],
  ['啰', []],
]);

describe('Hán Việt lots (M3.4d, Q493)', () => {
  it('reads back what was approved, with who reviewed it, when and its hash', () => {
    const parsed = parseHanVietLot(lot);
    expect(parsed.meta).toMatchObject(meta);
    expect(parsed.sha256).toMatch(/^[0-9a-f]{64}$/u);
    expect([...parsed.readings]).toEqual([
      ['学', ['học']],
      ['好', ['hảo', 'hiếu']],
      ['啰', []],
    ]);
  });

  it('writes "-" for a character nobody could confirm, and refuses an empty cell', () => {
    expect(lot).toContain('\n啰\t-\n');
    const body = '啰\t\n';
    const digest = createHash('sha256').update(body).digest('hex');
    const header = lot.slice(0, lot.indexOf('# sha256'));
    expect(() =>
      parseHanVietLot(`${header}# sha256: ${digest}\n${body}`),
    ).toThrow('啰');
  });

  it.each([
    ['a value changed after the review', lot.replace('học', 'hộc')],
    ['a row added after the review', `${lot}日\tnhật\n`],
    ['no reviewer', lot.replace(/# reviewer:.*\n/u, '')],
    ['the drafter as reviewer', lot.replace('agent duyệt', 'agent soạn')],
    ['a bad date', lot.replace('2026-12-12', '12/12')],
  ])('refuses %s', (_, text) => {
    expect(() => parseHanVietLot(text)).toThrow();
  });

  it.each([['Học'], ['hoc2'], ['học '], ['học,'], [''], ['họăc']])(
    'refuses to write the reading %j',
    (reading) => {
      expect(() => formatHanVietLot(meta, [['学', [reading]]])).toThrow('学');
    },
  );

  it('accepts a tone on the marked vowel, in one syllable or several', () => {
    const text = formatHanVietLot(meta, [['或', ['hoặc', 'cửu nguyệt']]]);
    expect(parseHanVietLot(text).readings.get('或')).toHaveLength(2);
  });
});

describe('composeWordHanViet', () => {
  const readings = new Map([
    ['学', ['học']],
    ['生', ['sinh']],
    ['好', ['hảo', 'hiếu']],
    ['啰', []],
  ]);

  it('joins the readings when every character has exactly one', () => {
    expect(composeWordHanViet('学生', readings)).toBe('học sinh');
  });

  it.each([['好学'], ['学啰'], ['学校'], ['学A'], ['学，生'], ['']])(
    'gives null for %j: never a guess',
    (word) => {
      expect(composeWordHanViet(word, readings)).toBeNull();
    },
  );
});
