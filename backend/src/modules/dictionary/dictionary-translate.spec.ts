import {
  parseGoogleTranslation,
  segmentChinese,
  translateRequest,
  TranslationCache,
  type TranslateWordEntry,
} from './dictionary-translate';

describe('translateRequest (Q569)', () => {
  it('sends a Latin query to Simplified Chinese', () => {
    expect(translateRequest('  Binance ')).toEqual({
      query: 'Binance',
      sourceLang: 'auto',
      targetLang: 'zh-CN',
    });
  });

  it('sends a Han query to Vietnamese', () => {
    expect(translateRequest('币安')).toEqual({
      query: '币安',
      sourceLang: 'auto',
      targetLang: 'vi',
    });
  });

  it('refuses what search refuses: empty, too long, markup, non-string', () => {
    expect(translateRequest('   ')).toBeNull();
    expect(translateRequest('a'.repeat(65))).toBeNull();
    expect(translateRequest('<script>')).toBeNull();
    expect(translateRequest(['Binance'])).toBeNull();
    expect(translateRequest(undefined)).toBeNull();
  });
});

describe('parseGoogleTranslation (Q569)', () => {
  it('joins the translated part of every segment and reads the detected language', () => {
    expect(
      parseGoogleTranslation([
        [
          ['你好，', 'Hello, ', null, null, 10],
          ['世界', 'world', null, null, 10],
        ],
        null,
        'en',
      ]),
    ).toEqual({ text: '你好，世界', detected: 'en' });
  });

  it('gives a null language when none is detected', () => {
    expect(parseGoogleTranslation([[['币安', 'Binance']]])).toEqual({
      text: '币安',
      detected: null,
    });
  });

  it.each([
    ['not an array', { sentences: [] }],
    ['no segment list', [null, null, 'en']],
    ['an empty segment list', [[], null, 'en']],
    ['a segment that is not a list', [['币安'], null, 'en']],
    ['a segment without text', [[[42, 'Binance']], null, 'en']],
    ['only blank text', [[['  ', 'Binance']], null, 'en']],
  ])('throws on %s', (_name, body) => {
    expect(() => parseGoogleTranslation(body)).toThrow();
  });
});

describe('segmentChinese (Q569)', () => {
  const words: TranslateWordEntry[] = [
    { id: 1, hanzi: '币', pinyin: 'bì', levelOrder: 6 },
    { id: 2, hanzi: '安', pinyin: 'ān', levelOrder: 4 },
    { id: 3, hanzi: '无线', pinyin: 'wú xiàn', levelOrder: null },
    { id: 4, hanzi: '网络', pinyin: 'wǎng luò', levelOrder: 4 },
    { id: 5, hanzi: '无线网络', pinyin: 'wú xiàn wǎng luò', levelOrder: null },
    { id: 6, hanzi: '网络', pinyin: 'wǎng luò', levelOrder: 2 },
    { id: 7, hanzi: '我', pinyin: 'wǒ', levelOrder: 1 },
  ];
  const lookups: string[][] = [];
  const lookup = (candidates: readonly string[]) => {
    lookups.push([...candidates]);
    return Promise.resolve(
      words.filter((word) => candidates.includes(word.hanzi)),
    );
  };

  beforeEach(() => {
    lookups.length = 0;
  });

  it('builds pinyin from the dictionary words of the translation', async () => {
    await expect(segmentChinese('币安', lookup)).resolves.toEqual({
      pinyin: 'bì ān',
      words: [
        { id: 1, hanzi: '币', pinyin: 'bì' },
        { id: 2, hanzi: '安', pinyin: 'ān' },
      ],
    });
  });

  it('prefers the fewest words and the lowest level entry of a homograph', async () => {
    const result = await segmentChinese('我网络', lookup);
    expect(result.words).toEqual([
      { id: 7, hanzi: '我', pinyin: 'wǒ' },
      { id: 6, hanzi: '网络', pinyin: 'wǎng luò' },
    ]);
    await expect(segmentChinese('无线网络', lookup)).resolves.toEqual({
      pinyin: 'wú xiàn wǎng luò',
      words: [{ id: 5, hanzi: '无线网络', pinyin: 'wú xiàn wǎng luò' }],
    });
  });

  it('leaves characters outside the dictionary and non-Han text without pinyin', async () => {
    await expect(segmentChinese('Wi-Fi 鑫我。', lookup)).resolves.toEqual({
      pinyin: 'wǒ',
      words: [{ id: 7, hanzi: '我', pinyin: 'wǒ' }],
    });
  });

  it('lists a repeated word once and asks the dictionary once', async () => {
    const result = await segmentChinese('我，我', lookup);
    expect(result).toEqual({
      pinyin: 'wǒ wǒ',
      words: [{ id: 7, hanzi: '我', pinyin: 'wǒ' }],
    });
    expect(lookups).toHaveLength(1);
  });

  it('does not ask the dictionary for text without Han characters', async () => {
    await expect(segmentChinese('Binance', lookup)).resolves.toEqual({
      pinyin: '',
      words: [],
    });
    expect(lookups).toHaveLength(0);
  });
});

describe('TranslationCache (Q569)', () => {
  it('returns a stored value until it expires', () => {
    const cache = new TranslationCache<string>(2, 1_000);
    cache.set('a', 'A', 0);
    expect(cache.get('a', 999)).toBe('A');
    expect(cache.get('a', 1_000)).toBeUndefined();
  });

  it('drops the oldest entry past its capacity', () => {
    const cache = new TranslationCache<string>(2, 1_000);
    cache.set('a', 'A', 0);
    cache.set('b', 'B', 0);
    cache.set('c', 'C', 0);
    expect(cache.get('a', 1)).toBeUndefined();
    expect(cache.get('b', 1)).toBe('B');
    expect(cache.get('c', 1)).toBe('C');
  });
});
