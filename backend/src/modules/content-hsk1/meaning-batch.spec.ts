import { join } from 'node:path';

import {
  batchIdOfDataSource,
  batchLevel,
  checkMeaningBatches,
  exampleStatusFor,
  hanOnly,
  type MeaningLexicon,
  loadMeaningLexicon,
  MAX_EXAMPLE_HAN,
  type MeaningBatch,
  meaningBatchContentSha256,
  segmentWords,
  syllableCounts,
  validateMeaningBatch,
} from './meaning-batch';

const lexicon: MeaningLexicon = loadMeaningLexicon(
  join(__dirname, '../../..'),
  'HSK1',
);

function batch(overrides: Partial<MeaningBatch> = {}): MeaningBatch {
  return {
    schemaVersion: 1,
    batchId: 'hsk1-vi-01',
    lessons: [1],
    dataSource: {
      code: 'HSK30_VI_HSK1_B01',
      name: 'Nghĩa tiếng Việt HSK1 lô 01',
      version: '1',
      license: 'Original content authored for HSK 3.0 APP',
      attribution: 'HSK 3.0 APP',
      notes: 'nháp',
    },
    review: {
      status: 'pending',
      reviewer: null,
      reviewedAt: null,
      contentSha256: null,
      notes: [],
    },
    properNames: [{ hanzi: '小雨', pinyin: 'Xiǎoyǔ', note: 'tên riêng' }],
    entries: [
      {
        hanzi: '个',
        pinyin: 'gè',
        partOfSpeech: 'lượng từ',
        meaningVi: '(lượng từ) cái, chiếc',
        examples: [
          {
            hanzi: '我有一个朋友。',
            pinyin: 'Wǒ yǒu yī ge péngyou.',
            translationVi: 'Tôi có một người bạn.',
          },
        ],
      },
      {
        hanzi: '学生',
        pinyin: 'xuéshēng',
        partOfSpeech: 'danh từ',
        meaningVi: 'học sinh, sinh viên',
        examples: [
          {
            hanzi: '小雨是学生。',
            pinyin: 'Xiǎoyǔ shì xuéshēng.',
            translationVi: 'Tiểu Vũ là học sinh.',
          },
        ],
      },
    ],
    ...overrides,
  };
}

const codes = (b: MeaningBatch, seen?: Set<string>) =>
  validateMeaningBatch(b, lexicon, seen).map((i) => i.code);

describe('meaning batch validator (P1–P2)', () => {
  it('accepts a well-formed pending batch', () => {
    expect(codes(batch())).toEqual([]);
  });

  it('segments sentences into HSK1 words and counts pinyin syllables', () => {
    expect(hanOnly('我有一个朋友。')).toBe('我有一个朋友');
    expect(hanOnly('我有3个朋友')).toBeNull();
    expect(
      segmentWords('我有一个朋友', new Set(lexicon.readings.keys())),
    ).toEqual(['我', '有', '一', '个', '朋友']);
    expect(
      segmentWords('我喜欢咖啡', new Set(lexicon.readings.keys())),
    ).toBeNull();
    expect(syllableCounts('Wǒ yǒu yī diǎnr.', lexicon.syllables).has(5)).toBe(
      true,
    );
    expect(
      syllableCounts('Xiǎoyǔ shì xuéshēng.', lexicon.syllables).has(5),
    ).toBe(true);
  });

  it('rejects words that are not an HSK1 reading, wrong tones included', () => {
    const b = batch();
    b.entries[0].pinyin = 'gě';
    expect(codes(b)).toContain('word_not_found');
  });

  it('rejects examples with non-HSK1 words, missing headword, bad pinyin or duplicates', () => {
    const b = batch();
    b.entries[0].examples = [
      { hanzi: '我喜欢咖啡。', pinyin: 'Wǒ xǐhuan kāfēi.', translationVi: 'x' },
      { hanzi: '我是学生。', pinyin: 'Wǒ shì.', translationVi: 'x' },
    ];
    expect(codes(b, new Set(['我是学生']))).toEqual(
      expect.arrayContaining([
        'example_above_level',
        'example_missing_word',
        'example_pinyin_count',
        'example_duplicate',
      ]),
    );
  });

  it('enforces meaning style and measure-word label', () => {
    const b = batch();
    b.entries[0].meaningVi = 'Cái.';
    expect(codes(b)).toEqual(
      expect.arrayContaining([
        'meaning_trailing_period',
        'meaning_capitalized',
        'measure_word_label',
      ]),
    );
  });

  it('approval needs reviewer, date and the content hash', () => {
    const b = batch({
      review: {
        status: 'approved',
        reviewer: null,
        reviewedAt: null,
        contentSha256: 'x',
        notes: [],
      },
    });
    expect(codes(b)).toEqual(
      expect.arrayContaining([
        'review_reviewer_missing',
        'review_date_missing',
        'review_hash_mismatch',
      ]),
    );
    const ok = batch();
    ok.review = {
      status: 'approved',
      reviewer: 'Người duyệt',
      reviewedAt: '2026-11-18',
      contentSha256: meaningBatchContentSha256(ok),
      notes: [],
    };
    expect(codes(ok)).toEqual([]);
    ok.entries[1].meaningVi = 'học trò';
    expect(codes(ok)).toEqual(['review_hash_mismatch']);
  });

  it('proper names must be built from HSK1 words', () => {
    expect(
      codes(
        batch({
          properNames: [{ hanzi: '咖啡', pinyin: 'Kāfēi', note: 'tên riêng' }],
        }),
      ),
    ).toContain('proper_name_above_level');
  });

  it('publishes examples only for an approved batch with reviewer, date and matching hash', () => {
    const b = batch();
    expect(exampleStatusFor(b)).toBe('draft');
    const approved = () => ({
      status: 'approved',
      reviewer: 'Người duyệt',
      reviewedAt: '2026-11-18',
      contentSha256: meaningBatchContentSha256(b),
      notes: [],
    });
    b.review = approved();
    expect(exampleStatusFor(b)).toBe('published');
    for (const broken of [
      { reviewer: null },
      { reviewer: '  ' },
      { reviewedAt: null },
      { reviewedAt: '18/11/2026' },
      { contentSha256: 'x' },
      { status: 'changes_requested' },
    ]) {
      b.review = { ...approved(), ...broken };
      expect(exampleStatusFor(b)).toBe('draft');
    }
    b.review = approved();
    b.entries[0].meaningVi = '(lượng từ) cái';
    expect(exampleStatusFor(b)).toBe('draft');
  });

  describe('HSK2–HSK3 (M1.2b)', () => {
    const root = join(__dirname, '../../..');
    const hsk2 = loadMeaningLexicon(root, 'HSK2');
    const hsk3 = loadMeaningLexicon(root, 'HSK3');
    const level2 = (over: Partial<MeaningBatch> = {}): MeaningBatch => ({
      ...batch(),
      batchId: 'hsk2-vi-01',
      lessons: [],
      dataSource: { ...batch().dataSource, code: 'HSK30_VI_HSK2_B01' },
      properNames: [],
      entries: [
        {
          hanzi: '得',
          pinyin: 'de',
          partOfSpeech: 'trợ từ',
          meaningVi: 'đặt sau động từ, tính từ để nối với bổ ngữ',
          examples: [
            {
              hanzi: '他跑得很快。',
              pinyin: 'Tā pǎo de hěn kuài.',
              translationVi: 'Anh ấy chạy rất nhanh.',
            },
          ],
        },
      ],
      ...over,
    });

    it('reads the level from the batch id and binds the DataSource code to it', () => {
      expect(batchLevel(level2())).toBe('HSK2');
      expect(batchLevel(batch())).toBe('HSK1');
      expect(validateMeaningBatch(level2(), hsk2)).toEqual([]);
      const wrong = level2();
      wrong.dataSource.code = 'HSK30_VI_HSK1_B01';
      expect(validateMeaningBatch(wrong, hsk2).map((i) => i.code)).toEqual([
        'data_source_code_invalid',
      ]);
      expect(
        validateMeaningBatch(level2(), hsk3).map((issue) => issue.code),
      ).toEqual(['batch_level_mismatch']);
    });

    it('takes only words of its own level, and examples of that level or below', () => {
      expect(hsk2.readings.has('学生')).toBe(false);
      expect(hsk2.vocabulary.has('学生')).toBe(true);
      expect(hsk2.vocabulary.has('代表')).toBe(false);
      expect(hsk3.vocabulary.has('代表')).toBe(true);
      const b = level2();
      b.entries[0].hanzi = '学生';
      b.entries[0].pinyin = 'xuéshēng';
      expect(validateMeaningBatch(b, hsk2).map((i) => i.code)).toContain(
        'word_not_found',
      );
      const above = level2();
      above.entries[0].examples[0] = {
        hanzi: '代表跑得很快。',
        pinyin: 'Dàibiǎo pǎo de hěn kuài.',
        translationVi: 'Đại biểu chạy rất nhanh.',
      };
      expect(validateMeaningBatch(above, hsk2).map((i) => i.code)).toEqual([
        'example_above_level',
      ]);
    });

    it('allows longer examples at higher levels', () => {
      expect([
        MAX_EXAMPLE_HAN.HSK1,
        MAX_EXAMPLE_HAN.HSK2,
        MAX_EXAMPLE_HAN.HSK3,
      ]).toEqual([12, 16, 20]);
    });
  });

  it('names a batch by the level in its data source code', () => {
    expect(batchIdOfDataSource('HSK30_VI_HSK1_B03')).toBe('hsk1-vi-03');
    expect(batchIdOfDataSource('HSK30_VI_HSK2_B01')).toBe('hsk2-vi-01');
    expect(batchIdOfDataSource('HSK20_TEXTBOOK_PO_V1')).toBe(
      'HSK20_TEXTBOOK_PO_V1',
    );
  });

  it('committed batches are valid, approved, and cover every HSK1–HSK3 reading once', () => {
    const root = join(__dirname, '../../..');
    const report = checkMeaningBatches(root);
    expect(report.issues).toEqual([]);
    expect(report.pending).toEqual([]);
    expect(report.coverage).toEqual({
      // 干 gān (khô) vào từ điển sau khi HSK1 được duyệt (Q358); lô HSK1 chỉ có 干 gàn.
      HSK1: { words: 499, covered: 498, missing: ['干 gān'], repeated: [] },
      HSK2: { words: 748, covered: 748, missing: [], repeated: [] },
      HSK3: { words: 955, covered: 955, missing: [], repeated: [] },
    });
  });
});
