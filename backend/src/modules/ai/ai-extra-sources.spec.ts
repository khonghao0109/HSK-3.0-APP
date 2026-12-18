import {
  type ExtraSourceDb,
  extraSourceCandidates,
  loadExtraSources,
} from './ai-extra-sources';

const hanzi = (text: string) => ({ kind: 'hanzi', hanzi: text });
const XIHUAN_MARKED = '^x[1-5]?i(?=[a-z:]*3)[1-5]?h[1-5]?u[1-5]?a[1-5]?n[1-5]?';

describe('extraSourceCandidates (chat-spec §3.1, B5)', () => {
  it.each([
    ['喜欢 nghĩa là gì?', [hanzi('喜欢')]],
    // A run of Han characters is one candidate, never its parts.
    ['我喜欢你', [hanzi('我喜欢你')]],
    ['“喜欢”，还有学习。', [hanzi('喜欢'), hanzi('还有学习')]],
    [
      'xǐhuan là gì',
      [{ kind: 'pinyin', key: 'xihuan', tonePattern: XIHUAN_MARKED }],
    ],
    [
      'xi3huan1',
      [
        {
          kind: 'pinyin',
          key: 'xihuan',
          tonePattern: '^x[1-5]?i3h[1-5]?u[1-5]?a[1-5]?n1',
        },
      ],
    ],
    [
      'nǚ là gì, lv4 thì sao',
      [
        {
          kind: 'pinyin',
          key: 'nu:',
          tonePattern: '^n[1-5]?u:(?=[a-z:]*3)[1-5]?',
        },
        { kind: 'pinyin', key: 'lu:', tonePattern: '^l[1-5]?u:4' },
      ],
    ],
    // Numbered pinyin with an apostrophe between syllables.
    [
      "xi1'an1",
      [{ kind: 'pinyin', key: 'xian', tonePattern: '^x[1-5]?i1a[1-5]?n1' }],
    ],
    // ü is written "ü" or "v"; the lookup key holds it as "u:".
    ['nü3', [{ kind: 'pinyin', key: 'nu:', tonePattern: '^n[1-5]?u:3' }]],
    ['nv3', [{ kind: 'pinyin', key: 'nu:', tonePattern: '^n[1-5]?u:3' }]],
    ['lv4', [{ kind: 'pinyin', key: 'lu:', tonePattern: '^l[1-5]?u:4' }]],
    // A colon always ends a token (lead, M7.4c5b): Vietnamese typed without
    // diacritics keeps the word after it.
    ['vi du:ma3', [{ kind: 'pinyin', key: 'ma', tonePattern: '^m[1-5]?a3' }]],
    [
      '我xǐhuan你',
      [
        hanzi('我'),
        { kind: 'pinyin', key: 'xihuan', tonePattern: XIHUAN_MARKED },
        hanzi('你'),
      ],
    ],
    // Written joined it names one word, with spaces each syllable is its own.
    [
      'ni3hao3',
      [
        {
          kind: 'pinyin',
          key: 'nihao',
          tonePattern: '^n[1-5]?i3h[1-5]?a[1-5]?o3',
        },
      ],
    ],
    [
      'ni3 hao3',
      [
        { kind: 'pinyin', key: 'ni', tonePattern: '^n[1-5]?i3' },
        { kind: 'pinyin', key: 'hao', tonePattern: '^h[1-5]?a[1-5]?o3' },
      ],
    ],
    // Known limit: each Latin piece that looks like numbered pinyin counts.
    [
      'user1@mail5.com',
      [
        {
          kind: 'pinyin',
          key: 'user',
          tonePattern: '^u[1-5]?s[1-5]?e[1-5]?r1',
        },
        {
          kind: 'pinyin',
          key: 'mail',
          tonePattern: '^m[1-5]?a[1-5]?i[1-5]?l5',
        },
      ],
    ],
    // CJK Extension B.
    ['\u{20000} là gì', [hanzi('\u{20000}')]],
    [
      'xǐhuan'.normalize('NFD'),
      [{ kind: 'pinyin', key: 'xihuan', tonePattern: XIHUAN_MARKED }],
    ],
  ])('%j', (message, expected) => {
    expect(extraSourceCandidates(message)).toEqual(expected);
  });

  // Acute and grave marks are Vietnamese too, and so is a bare syllable.
  it.each([
    'bà là gì',
    'mà',
    'ba',
    'an ninh',
    'là',
    'má ơi, xué là gì?',
    'Nghĩa của từ này là gì ạ',
    'HSK3, B1, 2026, xue6, hoc5tap',
    'a@b.cn 0912345678',
    // One letter and one digit is a level name, not a syllable (lead, L1).
    'trình độ A2',
    'a1',
    'e4',
    // A macron or a caron on a consonant is not a pinyin tone.
    'Škoda',
    'ňg',
    // The lookup key is a-z and ":" only.
    'ǟ',
    'ví dụ:3 từ',
    // "u:" is not a way to write ü here: the colon ends the token.
    'sau:5 tu',
    'thu:2 ban',
    'du:3',
    'u:4',
    'nu:3',
    'nu:3 là gì',
    'lu:e4',
    // One letter and one digit, however ü is written.
    'ü4',
    'v4',
    'A2',
    // A double apostrophe joins nothing.
    "xi1''an1",
  ])('finds no candidate in %j', (message) => {
    expect(extraSourceCandidates(message)).toEqual([]);
  });

  it('keeps the order of first appearance and each candidate once', () => {
    expect(
      extraSourceCandidates('mā và 喜欢, rồi 喜欢 và MĀ, cuối cùng 你'),
    ).toEqual([
      { kind: 'pinyin', key: 'ma', tonePattern: '^m[1-5]?a(?=[a-z:]*1)[1-5]?' },
      hanzi('喜欢'),
      hanzi('你'),
    ]);
  });

  it('looks at the first twenty candidates only', () => {
    const many = Array.from({ length: 30 }, (_, index) =>
      String.fromCodePoint(0x4e00 + index),
    );
    expect(extraSourceCandidates(many.join(' '))).toEqual(
      many.slice(0, 20).map(hanzi),
    );
  });
});

describe('loadExtraSources (query budget)', () => {
  const word = (id: number, text: string) => ({
    id,
    hanzi: text,
    pinyin: `py${String(id)}`,
    pinyinTone: null,
    meanings: [{ meaningVi: 'thích', partOfSpeech: 'v', usage: null }],
    examples: [
      { hanzi: '我喜欢你。', pinyin: null, translationVi: 'Tôi thích bạn.' },
    ],
  });
  function client(found: number[], rows = found.map((id) => word(id, '喜欢'))) {
    const calls: string[] = [];
    const args: unknown[] = [];
    return {
      calls,
      args,
      prisma: {
        $queryRaw: <T>(sql: { sql: string }) => {
          calls.push('$queryRaw');
          args.push(sql.sql);
          return Promise.resolve(found.map((id) => ({ id })) as T);
        },
        word: {
          findMany: (query: { where: unknown }) => {
            calls.push('word.findMany');
            args.push(query.where);
            return Promise.resolve(rows);
          },
        },
      } satisfies ExtraSourceDb,
    };
  }

  it('runs no query for a message without a candidate', async () => {
    const { prisma, calls } = client([7]);
    expect(await loadExtraSources(prisma, 'bà là gì, an ninh là gì')).toEqual(
      [],
    );
    expect(calls).toEqual([]);
  });

  it('runs one query when no word matches and two when one does', async () => {
    const none = client([]);
    expect(await loadExtraSources(none.prisma, '喜欢 là gì')).toEqual([]);
    expect(none.calls).toEqual(['$queryRaw']);

    const one = client([7]);
    expect(await loadExtraSources(one.prisma, '喜欢, xǐhuan, 你, 我')).toEqual([
      {
        key: 'word:7',
        title: '喜欢 py7',
        text: '喜欢 py7\n(v) thích\n我喜欢你。 — Tôi thích bạn.',
      },
    ]);
    expect(one.calls).toEqual(['$queryRaw', 'word.findMany']);
  });

  it('asks both reads for a Vietnamese meaning, as the export does', async () => {
    const { prisma, args } = client([7]);
    await loadExtraSources(prisma, '喜欢');
    expect(args[0]).toContain('"meaningVi" IS NOT NULL');
    expect(args[1]).toMatchObject({
      AND: expect.arrayContaining([
        { meanings: { some: { meaningVi: { not: null } } } },
      ]) as unknown,
    });
  });

  it('keeps five words, each once, in the order the lookup gave, and drops one that is gone', async () => {
    // 4 stopped being public between the two queries.
    const ids = [9, 3, 9, 4, 8, 1, 2, 6];
    const { prisma } = client(
      ids,
      [1, 3, 8, 9].map((id) => word(id, `字${String(id)}`)),
    );
    expect(
      (await loadExtraSources(prisma, '喜欢')).map(({ key }) => key),
    ).toEqual(['word:9', 'word:3', 'word:8', 'word:1']);
  });
});
