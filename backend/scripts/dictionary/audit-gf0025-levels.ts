import { createHash } from 'node:crypto';
import * as fs from 'fs';
import * as path from 'path';
import {
  planLevelFixes,
  readingsFromGfCsv,
  renderLevelFixSql,
  TRADITIONAL_FIXES,
  type LevelFixPlan,
} from '../../src/modules/dictionary-data/gf0025-reading-audit';

/**
 * GĐ4-CLOSE M1.1: so `parsed/final_words.json` cấp HSK2–HSK7-9 với GF0025-2021.
 *   npx ts-node scripts/dictionary/audit-gf0025-levels.ts            # chỉ in số đếm
 *   npx ts-node scripts/dictionary/audit-gf0025-levels.ts --list <audit.md>
 *   npx ts-node scripts/dictionary/audit-gf0025-levels.ts --write <migration.sql>
 * `--write` sửa `final_words.json` (DB mới) và ghi SQL migration (DB đã seed); chạy `--list` trước đó.
 * shortcut: chạy lại `build-final.ts` sẽ ghi đè bản sửa này; nếu cần build lại, chạy tiếp script này.
 */
const LEVELS = ['1', '2', '3', '4', '5', '6', '7-9'];
type FinalWord = {
  hanzi: string;
  pinyin: string;
  pinyin_tone?: string | null;
  traditional?: string | null;
  level: string | null;
};

const finalPath = path.join(__dirname, 'parsed/final_words.json');
const words = JSON.parse(fs.readFileSync(finalPath, 'utf-8')) as FinalWord[];
const gf = LEVELS.map((n) => ({
  level: `HSK${n}`,
  readings: readingsFromGfCsv(
    fs.readFileSync(path.join(__dirname, `raw/gf0025-hsk${n}.csv`), 'utf-8'),
  ),
}));
const plan = planLevelFixes(
  gf,
  words.map((w) => ({ ...w, pinyinTone: w.pinyin_tone ?? null })),
);

const option = (name: string) => {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
};
const counts = (items: { level: string }[]) =>
  LEVELS.slice(1).map((n) => items.filter((i) => i.level === `HSK${n}`).length);
console.table({
  corrections: counts(plan.corrections),
  unlink: counts(plan.unlink),
  link: counts(plan.link),
  ...Object.fromEntries(
    (
      [
        'lower_level',
        'variant',
        'needs_split',
        'other_reading',
        'no_word',
      ] as const
    ).map((r) => [r, counts(plan.reported.filter((i) => i.reason === r))]),
  ),
});

const REASONS: Record<LevelFixPlan['reported'][number]['reason'], string> = {
  lower_level: 'đã thuộc cấp thấp hơn',
  variant: 'biến thể của mục đã có',
  needs_split: 'cần dòng `Word` riêng theo thanh',
  other_reading: 'giữ cấp: `Word` chỉ có cách đọc khác',
  no_word: 'CC-CEDICT không có',
};

const listPath = option('--list');
if (listPath) {
  const sections = LEVELS.slice(1).flatMap((n) => {
    const at = <T extends { level: string }>(items: T[]) =>
      items.filter((i) => i.level === `HSK${n}`);
    const row = (cells: string[]) => `| ${cells.join(' | ')} |`;
    return [
      `### HSK${n}`,
      '',
      '| Loại | Mã GF | Chữ | Hiện tại | Theo GF0025 |',
      '| --- | --- | --- | --- | --- |',
      ...at(plan.corrections).map((c) =>
        row(['sửa thanh', c.gfId, c.hanzi, c.from ?? '—', c.to]),
      ),
      ...at(plan.unlink).map((u) =>
        row([
          'gỡ cấp',
          '—',
          u.hanzi,
          u.pinyinTone ?? u.pinyin,
          'không thuộc cấp',
        ]),
      ),
      ...at(plan.link).map((l) =>
        row([
          'gán cấp',
          l.gfId,
          l.hanzi,
          'chưa có cấp',
          l.pinyinTone ?? l.pinyin,
        ]),
      ),
      ...at(plan.reported).map((r) =>
        row(['chỉ báo', r.gfId, r.hanzi, REASONS[r.reason], r.pinyin]),
      ),
      '',
    ];
  });
  sections.push(
    '### Chữ phồn thể',
    '',
    '| Chữ | Cách đọc đã sửa | Hiện tại | Theo CC-CEDICT |',
    '| --- | --- | --- | --- |',
    ...TRADITIONAL_FIXES.map(
      (t) => `| ${t.hanzi} | ${t.tone} | ${t.from} | ${t.to} |`,
    ),
    '',
  );
  fs.writeFileSync(listPath, sections.join('\n'), 'utf-8');
}

const sql = renderLevelFixSql(plan);
console.log('migration sha256', createHash('sha256').update(sql).digest('hex'));
const sqlPath = option('--write');
if (sqlPath) {
  const id = (w: { hanzi: string; pinyin: string }, tone: string | null) =>
    `${w.hanzi}\u0000${w.pinyin}\u0000${tone ?? ''}`;
  const byId = new Map(words.map((w) => [id(w, w.pinyin_tone ?? null), w]));
  for (const u of plan.unlink) byId.get(id(u, u.pinyinTone))!.level = null;
  for (const c of plan.corrections) {
    const word = byId.get(id(c, c.from))!;
    byId.delete(id(c, c.from));
    byId.set(id(c, c.to), word);
    word.pinyin_tone = c.to;
  }
  for (const l of plan.link) byId.get(id(l, l.pinyinTone))!.level = l.level;
  for (const t of TRADITIONAL_FIXES) {
    const word = words.find(
      (w) =>
        w.hanzi === t.hanzi &&
        w.pinyin_tone === t.tone &&
        w.traditional === t.from,
    );
    if (word) word.traditional = t.to;
  }
  fs.writeFileSync(finalPath, JSON.stringify(words, null, 2), 'utf-8');
  fs.writeFileSync(sqlPath, sql, 'utf-8');
}
