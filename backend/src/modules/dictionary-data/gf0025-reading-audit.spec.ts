import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  auditReadings,
  compactPinyin,
  expandGfRow,
  parseCsv,
  planLevelFixes,
  planSplitReadings,
  readingsFromCedict,
  renderSplitRows,
  readingsFromGfCsv,
  renderLevelFixSql,
  renderMigrationSql,
  toNumberedTones,
} from './gf0025-reading-audit';

const root = join(__dirname, '../../..');
const dictionaryDir = join(root, 'scripts/dictionary');
const migrationPath = join(
  root,
  'prisma/migrations/20261117120000_hsk1_reading_fix_gf0025/migration.sql',
);

type FinalWord = {
  hanzi: string;
  pinyin: string;
  pinyin_tone?: string | null;
  traditional?: string | null;
  level: string | null;
};

describe('gf0025 reading audit', () => {
  it('converts marked pinyin to numbered tones using the Word syllables', () => {
    expect(toNumberedTones('gè', 'ge')).toBe('ge4');
    expect(toNumberedTones('ma', 'ma')).toBe('ma5');
    expect(toNumberedTones('xiǎopéngyǒu', 'xiao peng you')).toBe(
      'xiao3 peng2 you3',
    );
    expect(toNumberedTones('nǚ’ér', 'nu: er')).toBe('nu:3 er2');
    expect(toNumberedTones('yíxiàr', 'yi xia r')).toBe('yi2 xia4 r5');
    expect(toNumberedTones('chē shang', 'che shang')).toBe('che1 shang5');
    expect(toNumberedTones('gè', 'ga')).toBeNull();
  });

  it('compacts pinyin for matching (ü → u:, no spaces or apostrophes)', () => {
    expect(compactPinyin('nǚ’ér')).toBe('nu:er');
    expect(compactPinyin('xiao3 peng2 you3')).toBe('xiaopengyou');
  });

  it('expands variants and drops example-only entries', () => {
    const variants = JSON.stringify([
      { Simplified: '子', Pinyin: 'zi' },
      { Simplified: '桌子', Pinyin: 'zhuōzi', Example: '1' },
    ]);
    expect(
      expandGfRow({
        id: 'L1-1',
        simplified: '子（桌子）',
        pinyin: 'zi',
        variants,
      }),
    ).toEqual([{ id: 'L1-1', hanzi: '子', pinyin: 'zi' }]);
    expect(parseCsv('a,"b ""c"", d"\n1,2\n')).toEqual([
      ['a', 'b "c", d'],
      ['1', '2'],
    ]);
  });

  it('classifies corrections, spurious readings, missing and ambiguous entries', () => {
    const audit = auditReadings(
      [
        { id: 'L1-1', hanzi: '个', pinyin: 'gè' },
        { id: 'L1-2', hanzi: '六', pinyin: 'liù' },
        { id: 'L1-3', hanzi: '干', pinyin: 'gān' },
        { id: 'L1-4', hanzi: '干', pinyin: 'gàn' },
        { id: 'L1-5', hanzi: '车上', pinyin: 'chē shang' },
      ],
      [
        { hanzi: '个', pinyin: 'ge', pinyinTone: 'ge3' },
        { hanzi: '六', pinyin: 'liu', pinyinTone: 'liu4' },
        { hanzi: '六', pinyin: 'lu', pinyinTone: 'lu4' },
        { hanzi: '干', pinyin: 'gan', pinyinTone: 'gan3' },
      ],
    );
    expect(audit.corrections).toEqual([
      { hanzi: '个', pinyin: 'ge', from: 'ge3', to: 'ge4', gfId: 'L1-1' },
    ]);
    expect(audit.spurious).toEqual([
      { hanzi: '六', pinyin: 'lu', pinyinTone: 'lu4' },
    ]);
    expect(audit.missing.map((m) => m.hanzi)).toEqual(['车上']);
    expect(audit.ambiguous).toEqual([
      {
        hanzi: '干',
        pinyin: 'gan',
        pinyinTone: 'gan3',
        candidates: ['gan1', 'gan4'],
      },
    ]);
    expect(audit.ok).toBe(1);
  });

  it('renders guarded SQL keyed by (hanzi, pinyin) and escapes quotes', () => {
    const sql = renderMigrationSql({
      corrections: [
        { hanzi: "x'", pinyin: 'ge', from: 'ge3', to: 'ge4', gfId: 'L1-1' },
      ],
      spurious: [{ hanzi: '六', pinyin: 'lu', pinyinTone: 'lu4' }],
      missing: [],
      ambiguous: [],
      ok: 0,
    });
    expect(sql).toContain(
      `UPDATE "Word" SET "pinyinTone" = 'ge4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = 'x''' AND "pinyin" = 'ge' AND "pinyinTone" = 'ge3';`,
    );
    expect(sql).toContain(
      `l."code" = 'HSK1' AND w."hanzi" = '六' AND w."pinyin" = 'lu';`,
    );
    expect(sql).not.toMatch(/DELETE FROM "Word"\b/);
  });

  it('Q358: reports a missing heteronym reading once one reading is stored', () => {
    const gf = [
      { id: 'L1-3', hanzi: '干', pinyin: 'gān' },
      { id: 'L1-4', hanzi: '干', pinyin: 'gàn' },
    ];
    const one = auditReadings(gf, [
      { hanzi: '干', pinyin: 'gan', pinyinTone: 'gan1' },
    ]);
    expect(one.missing.map((m) => m.id)).toEqual(['L1-4']);
    expect(one.ok).toBe(1);
    const both = auditReadings(gf, [
      { hanzi: '干', pinyin: 'gan', pinyinTone: 'gan1' },
      { hanzi: '干', pinyin: 'gan', pinyinTone: 'gan4' },
    ]);
    expect(both.missing).toEqual([]);
    expect(both.ok).toBe(2);
  });

  describe('planLevelFixes (GĐ4-CLOSE M1.1, HSK2 up)', () => {
    const word = (hanzi: string, tone: string, level: string | null) => ({
      hanzi,
      pinyin: tone.replace(/\d/g, ''),
      pinyinTone: tone,
      level,
    });
    const gf = [
      { level: 'HSK1', readings: [{ id: 'L1-1', hanzi: '了', pinyin: 'le' }] },
      {
        level: 'HSK2',
        readings: [
          { id: 'L2-1', hanzi: '只', pinyin: 'zhǐ' },
          { id: 'L2-2', hanzi: '表示', pinyin: 'biǎoshì' },
          { id: 'L2-3', hanzi: '那时候', pinyin: 'nàshíhou' },
          { id: 'L2-3', hanzi: '那时', pinyin: 'nàshí' },
          { id: 'L2-4', hanzi: '不太', pinyin: 'bù tài' },
          { id: 'L2-5', hanzi: '了', pinyin: 'le' },
        ],
      },
      {
        level: 'HSK3',
        readings: [
          { id: 'L3-1', hanzi: '了', pinyin: 'liǎo' },
          { id: 'L3-2', hanzi: '只', pinyin: 'zhī' },
          { id: 'L3-3', hanzi: '卷', pinyin: 'juǎn' },
        ],
      },
    ];
    const plan = planLevelFixes(gf, [
      word('了', 'le5', 'HSK1'),
      word('了', 'liao3', null),
      word('只', 'zhi1', 'HSK2'),
      word('示', 'shi4', 'HSK2'),
      word('表示', 'biao3 shi4', null),
      word('那时候', 'na4 shi2 hou5', 'HSK2'),
      word('那时', 'na4 shi2', null),
      word('卷', 'juan4', null),
    ]);

    it('corrects tones and unlinks readings the level does not have', () => {
      expect(
        plan.corrections.map((c) => [c.level, c.hanzi, c.from, c.to]),
      ).toEqual([
        ['HSK2', '只', 'zhi1', 'zhi3'],
        ['HSK3', '卷', 'juan4', 'juan3'],
      ]);
      expect(plan.unlink.map((u) => [u.level, u.hanzi])).toEqual([
        ['HSK2', '示'],
      ]);
    });

    it('links an existing Word that has no level, and only reports the rest', () => {
      expect(plan.link.map((l) => [l.level, l.hanzi, l.pinyinTone])).toEqual([
        ['HSK2', '表示', 'biao3 shi4'],
        ['HSK3', '了', 'liao3'],
        ['HSK3', '卷', 'juan3'],
      ]);
      const reported = plan.reported.map((r) => [r.reason, r.gfId, r.hanzi]);
      expect(reported).toEqual([
        ['variant', 'L2-3', '那时'],
        ['no_word', 'L2-4', '不太'],
        ['lower_level', 'L2-5', '了'],
        ['needs_split', 'L3-2', '只'],
      ]);
    });

    it('unlinks before correcting, so a reading moving to a higher level leaves the lower one (圈)', () => {
      const moved = planLevelFixes(
        [
          { level: 'HSK1', readings: [] },
          {
            level: 'HSK2',
            readings: [{ id: 'L2-1', hanzi: '圈', pinyin: 'quān' }],
          },
          {
            level: 'HSK3',
            readings: [{ id: 'L3-1', hanzi: '圈', pinyin: 'juàn' }],
          },
        ],
        [word('圈', 'quan1', 'HSK2'), word('圈', 'juan1', 'HSK2')],
      );
      const sql = renderLevelFixSql(moved);
      expect(sql.indexOf('DELETE')).toBeGreaterThan(-1);
      expect(sql.indexOf('DELETE')).toBeLessThan(sql.indexOf('UPDATE "Word"'));
      expect(sql.indexOf('UPDATE "Word"')).toBeLessThan(sql.indexOf('INSERT'));
      expect(sql).toMatch(/DELETE .*'HSK2'.*'juan1'/);
    });

    it('keeps the level when unlinking would drop the word from the list (出血 xuè, GF xiě)', () => {
      const kept = planLevelFixes(
        [
          { level: 'HSK1', readings: [] },
          {
            level: 'HSK2',
            readings: [{ id: 'L2-1', hanzi: '出血', pinyin: 'chūxiě' }],
          },
        ],
        [word('出血', 'chu1 xue4', 'HSK2')],
      );
      expect(kept.unlink).toEqual([]);
      expect(kept.reported.map((r) => [r.reason, r.hanzi])).toEqual([
        ['other_reading', '出血'],
      ]);
    });

    it('renders guarded SQL with the DB level code and never touches Word rows otherwise', () => {
      const sql = renderLevelFixSql({
        corrections: [],
        unlink: [
          { level: 'HSK7-9', hanzi: '宙', pinyin: 'zhou', pinyinTone: 'zhou4' },
        ],
        link: [
          {
            level: 'HSK7-9',
            gfId: 'L7-1',
            hanzi: '审',
            pinyin: 'shen',
            pinyinTone: 'shen3',
          },
        ],
        reported: [],
      });
      expect(sql).toContain(
        `l."code" = 'HSK7_9' AND w."hanzi" = '宙' AND w."pinyin" = 'zhou' AND w."pinyinTone" = 'zhou4'`,
      );
      expect(sql).toContain(`ds."code" = 'HSK_WORD_LIST_HSK7_9'`);
      expect(sql).toContain('ON CONFLICT ("wordId", "levelId") DO NOTHING');
      expect(sql).not.toMatch(/DELETE FROM "Word"|INSERT INTO "Word" /);
    });
  });

  describe('committed data', () => {
    const gf = readingsFromGfCsv(
      readFileSync(join(dictionaryDir, 'raw/gf0025-hsk1.csv'), 'utf-8'),
    );
    const finalWords = JSON.parse(
      readFileSync(join(dictionaryDir, 'parsed/final_words.json'), 'utf-8'),
    ) as FinalWord[];
    const byKey = new Map(
      finalWords.map((w) => [`${w.hanzi}\u0000${w.pinyin}`, w]),
    );

    it('HSK1 in final_words.json matches GF0025-2021: 499 readings (incl. 干 gàn, Q358), no correction left', () => {
      const hsk1 = finalWords
        .filter((w) => w.level === 'HSK1')
        .map((w) => ({
          hanzi: w.hanzi,
          pinyin: w.pinyin,
          pinyinTone: w.pinyin_tone ?? null,
        }));
      const audit = auditReadings(gf, hsk1);
      expect(hsk1).toHaveLength(499);
      expect(audit.corrections).toEqual([]);
      expect(audit.spurious).toEqual([]);
      expect(audit.ambiguous).toEqual([]);
      expect(audit.ok).toBe(499);
      expect(audit.missing.map((m) => m.hanzi)).not.toContain('干');
    });

    it('migration agrees with final_words.json: 36 tone fixes, 32 HSK1 links removed', () => {
      const sql = readFileSync(migrationPath, 'utf-8');
      const updates = [
        ...sql.matchAll(
          /SET "pinyinTone" = '([^']+)'.*?"hanzi" = '([^']+)' AND "pinyin" = '([^']+)' AND "pinyinTone" = '([^']+)';/g,
        ),
      ];
      const deletes = [
        ...sql.matchAll(/w\."hanzi" = '([^']+)' AND w\."pinyin" = '([^']+)';/g),
      ];
      expect(updates).toHaveLength(36);
      expect(deletes).toHaveLength(32);
      for (const [, to, hanzi, pinyin, from] of updates) {
        expect(from).not.toBe(to);
        // Một (hanzi, pinyin) có thể có dòng khác thanh (过 guò / guo).
        expect(
          finalWords.some(
            (w) =>
              w.hanzi === hanzi && w.pinyin === pinyin && w.pinyin_tone === to,
          ),
        ).toBe(true);
      }
      for (const [, hanzi, pinyin] of deletes) {
        // GĐ4-CLOSE M1.1 có thể gán lại cấp cao hơn (了 liǎo là HSK3), không bao giờ HSK1.
        expect(byKey.get(`${hanzi}\u0000${pinyin}`)).toBeDefined();
        expect(byKey.get(`${hanzi}\u0000${pinyin}`)?.level).not.toBe('HSK1');
      }
      expect(sql).not.toMatch(/DELETE FROM "Word"\b/);
    });

    it('the approval record holds the hashes of its own list and of the migration (Q493)', () => {
      const sha = (text: string) =>
        createHash('sha256').update(text).digest('hex');
      const record = readFileSync(
        join(root, '../docs/content/gf0025-level-audit.md'),
        'utf-8',
      );
      const name = '20261214130100_hsk2_9_reading_fix_gf0025';
      const list = record.slice(record.indexOf('\n### HSK2\n') + 1);
      const migration = readFileSync(
        join(root, `prisma/migrations/${name}/migration.sql`),
        'utf-8',
      );
      expect(record).toContain(
        `(từ \`### HSK2\` tới hết file): \`${sha(list)}\``,
      );
      expect(record).toContain(`migration \`${name}\`: \`${sha(migration)}\``);
    });

    it('the traditional form of every word with a level belongs to its reading in CC-CEDICT (脏 zāng is 髒, not 臟)', () => {
      const key = (hanzi: string, tone: string) =>
        `${hanzi}\u0000${tone.toLowerCase().replace(/[\s·]/gu, '')}`;
      const forms = new Map<string, string[]>();
      for (const line of readFileSync(
        join(dictionaryDir, 'raw/cedict_ts.u8'),
        'utf-8',
      ).split(/\r?\n/u)) {
        const entry = /^(\S+) (\S+) \[([^\]]+)\]/u.exec(line);
        if (!entry) continue;
        const k = key(entry[2], entry[3]);
        forms.set(k, [...(forms.get(k) ?? []), entry[1]]);
      }
      // Chuẩn có cách đọc mà CC-CEDICT không có: không có gì để so.
      const wrong = finalWords
        .filter((w) => w.level !== null && w.pinyin_tone)
        .filter((w) => {
          const known = forms.get(key(w.hanzi, w.pinyin_tone ?? ''));
          return known && !known.includes(w.traditional ?? w.hanzi);
        })
        .map((w) => `${w.hanzi} ${w.pinyin_tone} ${w.traditional}`);
      expect(wrong).toEqual([]);
    });

    it('HSK2–HSK7-9 in final_words.json need no more fixes (GĐ4-CLOSE M1.1), and the migration agrees', () => {
      const levels = ['1', '2', '3', '4', '5', '6', '7-9'].map((n) => ({
        level: `HSK${n}`,
        readings: readingsFromGfCsv(
          readFileSync(join(dictionaryDir, `raw/gf0025-hsk${n}.csv`), 'utf-8'),
        ),
      }));
      const plan = planLevelFixes(
        levels,
        finalWords.map((w) => ({ ...w, pinyinTone: w.pinyin_tone ?? null })),
      );
      expect(plan.corrections).toEqual([]);
      expect(plan.unlink).toEqual([]);
      expect(plan.link).toEqual([]);

      const sql = readFileSync(
        join(
          root,
          'prisma/migrations/20261214130100_hsk2_9_reading_fix_gf0025/migration.sql',
        ),
        'utf-8',
      );
      const count = (pattern: RegExp) => [...sql.matchAll(pattern)].length;
      expect(count(/^UPDATE "Word" SET "pinyinTone" /gm)).toBe(217);
      expect(count(/^UPDATE "Word" SET "traditional" /gm)).toBe(11);
      expect(count(/^DELETE FROM "WordLevel" /gm)).toBe(141);
      expect(count(/^INSERT INTO "WordLevel" /gm)).toBe(20);
      expect(sql).not.toMatch(/DELETE FROM "Word"\b|INSERT INTO "Word"\s/);
      const byReading = new Map(
        finalWords.map((w) => [
          `${w.hanzi}\u0000${w.pinyin}\u0000${w.pinyin_tone ?? ''}`,
          w,
        ]),
      );
      const links = [
        ...sql.matchAll(
          /l\."code" = '([^']+)' LEFT JOIN .*w\."hanzi" = '([^']+)' AND w\."pinyin" = '([^']+)' AND w\."pinyinTone" = '([^']+)'/g,
        ),
      ];
      expect(links).toHaveLength(20);
      for (const [, code, hanzi, pinyin, tone] of links) {
        expect(
          byReading.get(`${hanzi}\u0000${pinyin}\u0000${tone}`)?.level,
        ).toBe(code.replace('_', '-'));
      }
    });
  });
});

describe('split readings (Q358)', () => {
  const cedict = readingsFromCedict(
    [
      '隻 只 [zhi1] /classifier for birds/',
      '只 只 [zhi1] /variant of 隻|只[zhi1]/',
      '只 只 [zhi3] /only/',
    ].join('\n'),
  );
  const item = (
    hanzi: string,
    pinyin: string,
    reason: 'needs_split' | 'no_word',
  ) => ({
    level: 'HSK3',
    gfId: 'L3-1',
    hanzi,
    pinyin,
    reason,
  });
  const words = [
    { hanzi: '只', pinyin: 'zhi', pinyinTone: 'zhi3' },
    { hanzi: '实在', pinyin: 'shi zai', pinyinTone: 'shi2 zai4' },
  ];

  it('builds the missing row from its own CC-CEDICT entry and skips what CC-CEDICT lacks', () => {
    const { split, skipped } = planSplitReadings(
      [
        item('只', 'zhī', 'needs_split'),
        item('实在', 'shízai', 'needs_split'),
        item('不太', 'bù tài', 'no_word'),
      ],
      words,
      cedict,
    );
    expect(split).toEqual([
      {
        level: 'HSK3',
        gfId: 'L3-1',
        hanzi: '只',
        traditional: '隻',
        pinyin: 'zhi',
        tone: 'zhi1',
        baseTone: 'zhi3',
        meanings: ['classifier for birds'],
      },
    ]);
    expect(skipped.map((s) => s.hanzi)).toEqual(['实在']);
  });

  it('the committed migration and final_words.json carry the same eight rows', () => {
    const sql = readFileSync(
      join(
        root,
        'prisma/migrations/20261215100000_hsk2_hsk3_reading_split/migration.sql',
      ),
      'utf8',
    );
    const rows = JSON.parse(
      readFileSync(join(dictionaryDir, 'parsed/final_words.json'), 'utf8'),
    ) as (FinalWord & { traditional: string; meaning_en: string[] })[];
    const keys = [
      ...sql.matchAll(/^ +\('(.+?)', '.+?', '(.+?)', '(.+?)', '(.+?)'/gmu),
    ];
    expect(keys).toHaveLength(8);
    for (const [, hanzi, pinyin, tone, baseTone] of keys) {
      const row = rows.find(
        (w) =>
          w.hanzi === hanzi && w.pinyin === pinyin && w.pinyin_tone === tone,
      )!;
      expect(sql).toContain(
        renderSplitRows([
          {
            level: row.level!,
            gfId: '',
            hanzi,
            traditional: row.traditional,
            pinyin,
            tone,
            baseTone,
            meanings: row.meaning_en,
          },
        ]),
      );
      const base = rows.find(
        (w) =>
          w.hanzi === hanzi &&
          w.pinyin === pinyin &&
          w.pinyin_tone === baseTone,
      )!;
      expect(base.meaning_en.some((m) => row.meaning_en.includes(m))).toBe(
        false,
      );
    }
  });
});
