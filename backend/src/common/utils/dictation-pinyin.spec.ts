import { comparePinyin, parseExpectedPinyin } from './dictation-pinyin';

/** R9 / Q455: tolerant pinyin dictation, three outcomes. */
describe('comparePinyin (R9)', () => {
  const nihao = { hanzi: '你好', pinyin: 'nǐ hǎo' };

  it.each([
    ['nǐ hǎo', 'exact'],
    ['ni3 hao3', 'exact'],
    ['ni3hao3', 'exact'],
    ['NǏ HǍO', 'exact'],
    ['  nǐhǎo  ', 'exact'],
    ['ní hǎo', 'exact'], // 3-3 sandhi
    ['nǐ hāo', 'tone_mismatch'],
    ['ni hao', 'tone_mismatch'], // no tones typed
    ['nihao', 'tone_mismatch'],
    ['ni3 hai3', 'wrong'],
    ['ni3', 'wrong'], // one syllable missing
    ['ni3 hao3 ma5', 'wrong'], // one syllable too many
    ['nǐǐ hǎo', 'wrong'], // two marks on one syllable
    ['ni3 hǎo3', 'wrong'], // mark and number on one syllable
    ['', 'wrong'],
  ])('你好: %j → %s', (input, verdict) => {
    expect(comparePinyin(nihao, input)).toBe(verdict);
  });

  it.each([
    ['lǜ', 'exact'],
    ['lv4', 'exact'],
    ['lü4', 'exact'],
    ['lu:4', 'exact'],
    ['LV4', 'exact'],
    ['lu4', 'wrong'], // u is not ü
  ])('绿 (lǜ): %j → %s', (input, verdict) => {
    expect(comparePinyin({ hanzi: '绿', pinyin: 'lǜ' }, input)).toBe(verdict);
  });

  it('accepts v for ü inside a word', () => {
    expect(comparePinyin({ hanzi: '女儿', pinyin: 'nǚ ér' }, 'nv3er2')).toBe(
      'exact',
    );
  });

  it.each([
    ["xī'ān", 'exact'],
    ["xi1'an1", 'exact'],
    ['xi1an1', 'exact'],
    ['xī ān', 'exact'],
    ["xi'an", 'tone_mismatch'],
    ['xian1', 'tone_mismatch'], // two syllables, the first without a tone
  ])("西安 (xī'ān): %j → %s", (input, verdict) => {
    expect(comparePinyin({ hanzi: '西安', pinyin: "xī'ān" }, input)).toBe(
      verdict,
    );
  });

  describe('一 and 不 sandhi', () => {
    it.each([
      ['yí gè', 'exact'],
      ['yī gè', 'exact'],
      ['yi2 ge4', 'exact'],
      ['yì gè', 'exact'],
      ['yǐ gè', 'tone_mismatch'],
      ['yí gē', 'tone_mismatch'],
    ])('一个 stored as yī gè: %j → %s', (input, verdict) => {
      expect(comparePinyin({ hanzi: '一个', pinyin: 'yī gè' }, input)).toBe(
        verdict,
      );
    });

    it('accepts the citation tone when the sandhi form was stored', () => {
      expect(
        comparePinyin({ hanzi: '一样', pinyin: 'yí yàng' }, 'yi1 yang4'),
      ).toBe('exact');
    });

    it.each([
      ['bú shì', 'exact'],
      ['bù shì', 'exact'],
      ['bu4 shi4', 'exact'],
      ['bǔ shì', 'tone_mismatch'],
      ['bū shì', 'tone_mismatch'],
    ])('不是 stored as bù shì: %j → %s', (input, verdict) => {
      expect(comparePinyin({ hanzi: '不是', pinyin: 'bù shì' }, input)).toBe(
        verdict,
      );
    });

    it('applies the 一 rule only to the character 一', () => {
      expect(comparePinyin({ hanzi: '衣服', pinyin: 'yī fu' }, 'yí fu')).toBe(
        'tone_mismatch',
      );
    });
  });

  describe('third-tone sandhi', () => {
    it('accepts a second tone before a third tone', () => {
      expect(comparePinyin({ hanzi: '可以', pinyin: 'kě yǐ' }, 'ké yǐ')).toBe(
        'exact',
      );
    });

    it('does not accept it before another tone', () => {
      expect(comparePinyin({ hanzi: '我们', pinyin: 'wǒ men' }, 'wó men')).toBe(
        'tone_mismatch',
      );
    });
  });

  describe('neutral tone', () => {
    it.each([
      ['yi1 fu', 'exact'],
      ['yi1 fu5', 'exact'],
      ['yi1 fu0', 'exact'],
      ['yī fu', 'exact'],
      ['yi1 fu2', 'tone_mismatch'],
    ])('衣服 (yī fu): %j → %s', (input, verdict) => {
      expect(comparePinyin({ hanzi: '衣服', pinyin: 'yī fu' }, input)).toBe(
        verdict,
      );
    });
  });

  it('ignores punctuation in the input and the hanzi', () => {
    expect(
      comparePinyin({ hanzi: '你好！', pinyin: 'nǐ hǎo' }, 'nǐ hǎo!'),
    ).toBe('exact');
  });

  it('rejects letters that are not pinyin', () => {
    expect(comparePinyin(nihao, 'ni3 hao3 é')).toBe('wrong');
    expect(comparePinyin(nihao, 'nĩ hǎo')).toBe('wrong');
  });
});

describe('parseExpectedPinyin', () => {
  it('reads one toned syllable per hanzi', () => {
    expect(parseExpectedPinyin('nǐ hǎo', '你好')).toEqual([
      { base: 'ni', tone: 3 },
      { base: 'hao', tone: 3 },
    ]);
    expect(parseExpectedPinyin('yi1 fu', '衣服')).toEqual([
      { base: 'yi', tone: 1 },
      { base: 'fu', tone: 5 },
    ]);
  });

  it('returns null when the syllables do not match the hanzi count', () => {
    expect(parseExpectedPinyin('nǐ', '你好')).toBeNull();
    expect(parseExpectedPinyin('nǐ hǎo', '你')).toBeNull();
  });

  it('returns null for an ambiguous split the author must disambiguate', () => {
    // fāngàn: fang an or fan gan.
    expect(parseExpectedPinyin('fāngàn', '方案')).toBeNull();
    expect(parseExpectedPinyin("fāng'àn", '方案')).toEqual([
      { base: 'fang', tone: 1 },
      { base: 'an', tone: 4 },
    ]);
  });

  it('returns null for text that is not pinyin', () => {
    expect(parseExpectedPinyin('你好', '你好')).toBeNull();
    expect(parseExpectedPinyin('', '你好')).toBeNull();
  });
});

describe('comparePinyin bounds (review 11/12)', () => {
  it('grades a long joined answer with many same-length splits', () => {
    const hanzi = '方案'.repeat(8);
    const pinyin = Array.from({ length: 8 }, () => "fāng'àn").join(' ');
    expect(comparePinyin({ hanzi, pinyin }, 'fāngàn'.repeat(8))).toBe('exact');
  });

  it('answers a long non-matching input quickly', () => {
    const hanzi = '先'.repeat(40);
    const pinyin = Array.from({ length: 40 }, () => 'xiān').join(' ');
    const started = performance.now();
    expect(comparePinyin({ hanzi, pinyin }, `${'xian'.repeat(36)}q`)).toBe(
      'wrong',
    );
    expect(comparePinyin({ hanzi, pinyin }, 'xian'.repeat(36))).toBe('wrong');
    expect(performance.now() - started).toBeLessThan(200);
  });

  it('parses a long unspaced authored pinyin quickly', () => {
    const started = performance.now();
    expect(
      parseExpectedPinyin(`${'xian'.repeat(39)}q`, '先'.repeat(40)),
    ).toBeNull();
    expect(
      parseExpectedPinyin('xian'.repeat(40), '先'.repeat(40)),
    ).toHaveLength(40);
    expect(performance.now() - started).toBeLessThan(200);
  });
});

/** G1 (review TL 11/12): 儿化 and toned nasals, as the textbook importer reads them. */
describe('erhua and toned nasals (G1)', () => {
  it.each([
    ['哪儿', 'nǎr'],
    ['哪儿', 'nar3'],
    ['一点儿', 'yìdiǎnr'],
    ['一会儿', 'yíhuìr'],
    ['这儿', 'zhèr'],
    ['嗯', 'ńg'],
  ])('parses %s written %j', (hanzi, pinyin) => {
    expect(parseExpectedPinyin(pinyin, hanzi)).not.toBeNull();
  });

  it('rejects a joined r that does not stand for 儿', () => {
    expect(parseExpectedPinyin('nǎr', '哪个')).toBeNull();
  });

  it.each([
    ['nǎr', 'exact'],
    ['nar3', 'exact'],
    ['nǎ er', 'exact'],
    ['na3 er', 'exact'],
    ['na3 er2', 'exact'], // the tone of 儿 is ignored
    ['nǎ ér', 'exact'],
    ['nàr', 'tone_mismatch'],
    ['na4 er', 'tone_mismatch'],
    ['nar', 'tone_mismatch'],
    // FIX2 P3 (TL): a detached r after a space or ' is the 儿 too.
    ['na3 r', 'exact'],
    ["nǎ'r", 'exact'],
    ['na r3', 'exact'],
    ['na3 r3', 'wrong'], // two tones for 哪
  ])('哪儿 (nǎr): %j → %s', (input, verdict) => {
    expect(comparePinyin({ hanzi: '哪儿', pinyin: 'nǎr' }, input)).toBe(
      verdict,
    );
  });

  it.each([
    [{ hanzi: '一点儿', pinyin: 'yìdiǎnr' }, 'yi4 dian3 er'],
    [{ hanzi: '一点儿', pinyin: 'yìdiǎn er' }, 'yìdiǎnr'],
    [{ hanzi: '一会儿', pinyin: 'yíhuìr' }, 'yi2hui4r'],
    [{ hanzi: '这儿', pinyin: 'zhèr' }, 'zhe4 er5'],
    [{ hanzi: '嗯', pinyin: 'ńg' }, 'ng2'],
  ])('%j accepts %j', (answer, input) => {
    expect(comparePinyin(answer, input)).toBe('exact');
  });

  it('grades a toneless nasal as a tone miss, like any toneless syllable (review fix1)', () => {
    expect(comparePinyin({ hanzi: '嗯', pinyin: 'ǹg' }, 'ng')).toBe(
      'tone_mismatch',
    );
    expect(comparePinyin({ hanzi: '嗯', pinyin: 'ǹg' }, 'ǹg')).toBe('exact');
    // Only where the answer has the nasal: a bare n is still no syllable.
    expect(comparePinyin({ hanzi: '你', pinyin: 'nǐ' }, 'n')).toBe('wrong');
  });

  it('still marks a wrong tone elsewhere in an erhua word (Q455)', () => {
    expect(comparePinyin({ hanzi: '这儿', pinyin: 'zhèr' }, 'zhe1 er')).toBe(
      'tone_mismatch',
    );
    expect(comparePinyin({ hanzi: '嗯', pinyin: 'ńg' }, 'ng4')).toBe(
      'tone_mismatch',
    );
  });

  it('keeps the tone of 儿 when it is not erhua (女儿 nǚ ér)', () => {
    expect(comparePinyin({ hanzi: '女儿', pinyin: 'nǚ ér' }, 'nv3 er4')).toBe(
      'tone_mismatch',
    );
  });
});

/** G2: full-width input is folded before reading (NFKC). */
describe('full-width input (G2)', () => {
  it('reads full-width letters and digits', () => {
    expect(
      comparePinyin({ hanzi: '你好', pinyin: 'nǐ hǎo' }, 'ｎｉ３ ｈａｏ３'),
    ).toBe('exact');
  });

  it('reads a full-width colon as ü', () => {
    expect(comparePinyin({ hanzi: '女', pinyin: 'nǚ' }, 'nu：3')).toBe('exact');
  });
});

/** FIX2 (review TL FIX1, P1-P3). */
describe('third-tone sandhi across erhua (FIX2 P1)', () => {
  it.each([
    [{ hanzi: '哪儿有', pinyin: 'nǎr yǒu' }, 'na2r you3'],
    [{ hanzi: '哪儿有', pinyin: 'nǎr yǒu' }, 'na2 er you3'],
    [{ hanzi: '有点儿冷', pinyin: 'yǒudiǎnr lěng' }, 'you2 dian2r leng3'],
    [{ hanzi: '一点儿也不', pinyin: 'yìdiǎnr yě bù' }, 'yi4 dian2r ye3 bu4'],
  ])('%j accepts %j', (answer, input) => {
    expect(comparePinyin(answer, input)).toBe('exact');
  });

  it('still needs a third tone after the erhua for the sandhi', () => {
    expect(
      comparePinyin({ hanzi: '哪儿去', pinyin: 'nǎr qù' }, 'na2r qu4'),
    ).toBe('tone_mismatch');
  });
});

describe('full-width colon (FIX2 P2)', () => {
  it('reads a colon after another letter as a separator', () => {
    expect(
      comparePinyin({ hanzi: '你好', pinyin: 'nǐ hǎo' }, 'ni3 hao3：'),
    ).toBe('exact');
    expect(comparePinyin({ hanzi: '女', pinyin: 'nǚ' }, 'nu:3')).toBe('exact');
  });

  it('reads a colon after a toned or spaced u syllable as punctuation (review FIX2)', () => {
    expect(comparePinyin({ hanzi: '我去', pinyin: 'wǒ qù' }, 'wo3 qu4：')).toBe(
      'exact',
    );
    expect(comparePinyin({ hanzi: '不', pinyin: 'bù' }, 'bu4 ：')).toBe(
      'exact',
    );
    expect(comparePinyin({ hanzi: '不', pinyin: 'bù' }, 'bù：')).toBe('exact');
    expect(parseExpectedPinyin('bǐrú： píngguǒ', '比如：苹果')).not.toBeNull();
    expect(parseExpectedPinyin('lù：', '路：')).toEqual([
      { base: 'lu', tone: 4 },
    ]);
    // Right after the bare u it is still ü.
    expect(parseExpectedPinyin('lu:4', '绿')).toEqual([
      { base: 'lv', tone: 4 },
    ]);
  });

  it('lets an author write a colon inside the pinyin', () => {
    expect(parseExpectedPinyin('tā shuō： nǐ hǎo', '他说：你好')).toEqual([
      { base: 'ta', tone: 1 },
      { base: 'shuo', tone: 1 },
      { base: 'ni', tone: 3 },
      { base: 'hao', tone: 3 },
    ]);
  });
});

describe('detached erhua r (FIX2 P3)', () => {
  it('is only the 儿 when grading, never in the authored pinyin', () => {
    expect(parseExpectedPinyin('nǎ r', '哪儿')).toBeNull();
    expect(comparePinyin({ hanzi: '这儿', pinyin: 'zhèr' }, "zhe4'r")).toBe(
      'exact',
    );
    expect(comparePinyin({ hanzi: '哪个', pinyin: 'nǎ ge' }, 'na3 r')).toBe(
      'wrong',
    );
  });
});
