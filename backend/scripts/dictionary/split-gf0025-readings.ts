import * as fs from 'fs';
import * as path from 'path';
import {
  planLevelFixes,
  planSplitReadings,
  readingsFromCedict,
  readingsFromGfCsv,
  renderSplitRows,
} from '../../src/modules/dictionary-data/gf0025-reading-audit';

/**
 * Tách dòng `Word` theo thanh cho HSK2–HSK3 (Q358). Danh sách lấy từ `planLevelFixes` của
 * `audit-gf0025-levels.ts` (mục `needs_split`), nên chạy **sau** script đó; không tự so lại cấp.
 *   npx ts-node scripts/dictionary/split-gf0025-readings.ts            # chỉ in, kèm các dòng VALUES cho migration
 *   npx ts-node scripts/dictionary/split-gf0025-readings.ts --write    # thêm dòng vào final_words.json
 * HSK4–HSK7_9 còn lại trong `docs/content/gf0025-level-audit.md`, làm khi soạn nghĩa các cấp đó.
 * shortcut: chạy lại `build-final.ts` sẽ ghi đè bản sửa này; nếu cần build lại, chạy tiếp script này.
 */
const SPLIT_LEVELS = new Set(['HSK2', 'HSK3']);
type FinalWord = {
  hanzi: string;
  traditional: string;
  pinyin: string;
  pinyin_tone?: string | null;
  meaning_en: string[];
  is_pure: boolean;
  level: string | null;
};

const raw = (name: string) =>
  fs.readFileSync(path.join(__dirname, 'raw', name), 'utf-8');
const finalPath = path.join(__dirname, 'parsed/final_words.json');
const words = JSON.parse(fs.readFileSync(finalPath, 'utf-8')) as FinalWord[];
const rows = words.map((w) => ({ ...w, pinyinTone: w.pinyin_tone ?? null }));
const gf = ['1', '2', '3', '4', '5', '6', '7-9'].map((n) => ({
  level: `HSK${n}`,
  readings: readingsFromGfCsv(raw(`gf0025-hsk${n}.csv`)),
}));
const { split, skipped } = planSplitReadings(
  planLevelFixes(gf, rows).reported.filter((r) => SPLIT_LEVELS.has(r.level)),
  rows,
  readingsFromCedict(raw('cedict_ts.u8')),
);

console.log(renderSplitRows(split));
for (const s of skipped)
  console.log(`-- bỏ qua ${s.gfId} ${s.hanzi} ${s.pinyin}: CC-CEDICT không có`);

if (process.argv.includes('--write') && split.length > 0) {
  for (const s of split) {
    const index = words.findIndex(
      (w) => w.hanzi === s.hanzi && w.pinyin_tone === s.baseTone,
    );
    const base = words[index];
    base.meaning_en = base.meaning_en.filter((m) => !s.meanings.includes(m));
    words.splice(index + 1, 0, {
      hanzi: s.hanzi,
      traditional: s.traditional,
      pinyin: s.pinyin,
      pinyin_tone: s.tone,
      meaning_en: s.meanings,
      is_pure: true,
      level: s.level,
    });
  }
  fs.writeFileSync(finalPath, JSON.stringify(words, null, 2), 'utf-8');
}
