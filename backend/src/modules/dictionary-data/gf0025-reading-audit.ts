import { normalizeMeaning } from '../../common/utils/normalize-meaning';
import { normalizePinyin } from '../../common/utils/normalize-pinyin';

/**
 * P4/P5 (PO 17/11/2026): so cách đọc HSK1 trong `Word` với danh sách chuẩn GF0025-2021.
 *
 * `Word` giữ một dòng cho mỗi `(hanzi, pinyin bỏ dấu)`; `pinyinTone` dạng số
 * (`ge4`, neutral = 5) lấy từ dòng CC-CEDICT đầu tiên nên có thể sai thanh, và
 * pipeline gắn cấp theo chữ Hán nên kéo theo cách đọc không thuộc HSK1.
 * Module thuần (không DB, không fs) để script và migration dùng chung, có test.
 */

export type Gf0025Reading = { id: string; hanzi: string; pinyin: string };
export type DbWordReading = {
  hanzi: string;
  pinyin: string;
  pinyinTone: string | null;
};

export type ReadingAudit = {
  corrections: {
    hanzi: string;
    pinyin: string;
    from: string | null;
    to: string;
    gfId: string;
  }[];
  /** Dòng HSK1 không khớp mục GF0025 nào theo (hanzi, pinyin bỏ dấu). */
  spurious: DbWordReading[];
  /** Mục GF0025 không có dòng `Word` HSK1 tương ứng. */
  missing: Gf0025Reading[];
  /** Nhiều mục GF0025 cùng (hanzi, pinyin bỏ dấu) khác thanh; dòng `Word` giữ nguyên. */
  ambiguous: {
    hanzi: string;
    pinyin: string;
    pinyinTone: string | null;
    candidates: string[];
  }[];
  ok: number;
};

const TONE_MARKS: Record<string, number> = { '̄': 1, '́': 2, '̌': 3, '̀': 4 };

/** Khoá so sánh: pinyin bỏ dấu, liền, chữ thường (`ü` → `u:`). */
export function compactPinyin(value: string): string {
  return normalizePinyin(value).replace(/[\s'’\-·]/g, '');
}

/** Một dòng CSV (đã tách cột) → các cách đọc; dòng có `Variants` lấy biến thể, bỏ ví dụ minh hoạ. */
export function expandGfRow(row: {
  id: string;
  simplified: string;
  pinyin: string;
  variants: string;
}): Gf0025Reading[] {
  if (row.variants.trim() === '') {
    return [{ id: row.id, hanzi: row.simplified, pinyin: row.pinyin }];
  }
  const parsed = JSON.parse(row.variants) as {
    Simplified: string;
    Pinyin: string;
    Example?: string;
  }[];
  return parsed
    .filter((variant) => variant.Example === undefined)
    .map((variant) => ({
      id: row.id,
      hanzi: variant.Simplified,
      pinyin: variant.Pinyin,
    }));
}

/**
 * Chuyển pinyin có dấu (`xiǎopéngyǒu`) sang dạng số theo cách tách âm tiết của
 * dòng `Word` (`xiao peng you` → `xiao3 peng2 you3`). Trả `null` khi không khớp chữ.
 */
export function toNumberedTones(
  marked: string,
  dbPinyin: string,
): string | null {
  const letters: string[] = [];
  const tones: number[] = [];
  for (const char of marked.toLowerCase().normalize('NFD')) {
    if (char in TONE_MARKS) {
      if (letters.length === 0) return null;
      tones[letters.length - 1] = TONE_MARKS[char];
    } else if (char === '̈') {
      letters.push(':');
    } else if (/[a-z]/.test(char)) {
      letters.push(char);
    } else if (!/[\s'’\-·]/.test(char)) {
      return null;
    }
  }
  const syllables = normalizePinyin(dbPinyin).split(' ');
  if (syllables.join('') !== letters.join('')) return null;
  let cursor = 0;
  return syllables
    .map((syllable) => {
      const end = cursor + syllable.length;
      const tone =
        tones.slice(cursor, end).find((value) => value !== undefined) ?? 5;
      cursor = end;
      return `${syllable}${tone}`;
    })
    .join(' ');
}

export function auditReadings(
  gf: Gf0025Reading[],
  db: DbWordReading[],
): ReadingAudit {
  const audit: ReadingAudit = {
    corrections: [],
    spurious: [],
    missing: [],
    ambiguous: [],
    ok: 0,
  };
  const key = (hanzi: string, pinyin: string) =>
    `${hanzi}\u0000${compactPinyin(pinyin)}`;
  const gfByKey = new Map<string, Gf0025Reading[]>();
  for (const reading of gf) {
    const k = key(reading.hanzi, reading.pinyin);
    gfByKey.set(k, [...(gfByKey.get(k) ?? []), reading]);
  }
  const dbKeys = new Set(db.map((row) => key(row.hanzi, row.pinyin)));
  for (const row of db) {
    const candidates = gfByKey.get(key(row.hanzi, row.pinyin));
    if (candidates === undefined) {
      audit.spurious.push(row);
      continue;
    }
    const numbered = candidates.map((c) => ({
      c,
      tone: toNumberedTones(c.pinyin, row.pinyin),
    }));
    if (numbered.some((n) => n.tone === null)) {
      throw new Error(`Không tách được âm tiết: ${row.hanzi} ${row.pinyin}`);
    }
    const distinct = [...new Set(numbered.map((n) => n.tone as string))];
    if (row.pinyinTone !== null && distinct.includes(row.pinyinTone)) {
      audit.ok += 1;
    } else if (distinct.length === 1) {
      audit.corrections.push({
        hanzi: row.hanzi,
        pinyin: row.pinyin,
        from: row.pinyinTone,
        to: distinct[0],
        gfId: numbered[0].c.id,
      });
    } else {
      audit.ambiguous.push({ ...row, candidates: distinct });
    }
  }
  const seenMissing = new Set<string>();
  for (const reading of gf) {
    const k = key(reading.hanzi, reading.pinyin);
    if (!dbKeys.has(k)) {
      if (!seenMissing.has(k)) {
        seenMissing.add(k);
        audit.missing.push(reading);
      }
      continue;
    }
    // Q358: GF0025 có nhiều cách đọc cùng pinyin bỏ dấu (干 gān / gàn) → mỗi cách đọc
    // có thanh cần một dòng Word riêng.
    if ((gfByKey.get(k)?.length ?? 0) < 2) continue;
    const rows = db.filter((row) => key(row.hanzi, row.pinyin) === k);
    const tones = (gfByKey.get(k) ?? []).map((c) =>
      toNumberedTones(c.pinyin, rows[0]?.pinyin ?? ''),
    );
    // Chưa dòng nào khớp thanh nào → đã báo ở `ambiguous`, không báo trùng.
    if (!rows.some((row) => tones.includes(row.pinyinTone))) continue;
    const tone = toNumberedTones(reading.pinyin, rows[0]?.pinyin ?? '');
    if (tone !== null && !rows.some((row) => row.pinyinTone === tone))
      audit.missing.push(reading);
  }
  return audit;
}

const sqlText = (value: string) => `'${value.replace(/'/g, "''")}'`;

/** SQL tường minh cũ → mới; khoá theo (hanzi, pinyin) vì id khác nhau giữa môi trường. */
export function renderMigrationSql(audit: ReadingAudit): string {
  const lines: string[] = [
    '-- P4/P5 (PO 17/11/2026): sửa dấu thanh HSK1 theo GF0025-2021 và gỡ cấp HSK1 của cách đọc không thuộc HSK1.',
    '-- Sinh bởi scripts/dictionary/audit-hsk1-readings.ts; mỗi UPDATE chỉ đổi khi giá trị cũ khớp. Không xoá dòng Word.',
    '',
  ];
  for (const c of audit.corrections) {
    lines.push(
      `-- ${c.gfId} ${c.hanzi}: ${c.from ?? 'NULL'} -> ${c.to}`,
      `UPDATE "Word" SET "pinyinTone" = ${sqlText(c.to)}, "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = ${sqlText(c.hanzi)} AND "pinyin" = ${sqlText(c.pinyin)} AND "pinyinTone" ${c.from === null ? 'IS NULL' : `= ${sqlText(c.from)}`};`,
    );
  }
  lines.push('');
  for (const s of audit.spurious) {
    lines.push(
      `-- gỡ HSK1: ${s.hanzi} ${s.pinyinTone ?? s.pinyin}`,
      `DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK1' AND w."hanzi" = ${sqlText(s.hanzi)} AND w."pinyin" = ${sqlText(s.pinyin)};`,
    );
  }
  return `${lines.join('\n')}\n`;
}

export type LeveledReading = DbWordReading & { level: string | null };

export type LevelFixPlan = {
  corrections: (ReadingAudit['corrections'][number] & { level: string })[];
  /** Cách đọc không thuộc cấp đang gán (kéo theo chữ Hán, hoặc chữ sai do OCR). */
  unlink: (DbWordReading & { level: string })[];
  /** `Word` đã có, chưa thuộc cấp nào, GF0025 xếp vào cấp này. */
  link: (DbWordReading & { level: string; gfId: string })[];
  /** Mục GF0025 không sửa tự động, kèm lý do. */
  reported: {
    level: string;
    gfId: string;
    hanzi: string;
    pinyin: string;
    reason:
      | 'lower_level'
      | 'variant'
      | 'needs_split'
      | 'other_reading'
      | 'no_word';
  }[];
};

/**
 * GĐ4-CLOSE M1.1: kế hoạch sửa HSK2–HSK7-9 (cấp đầu của `gf` là HSK1, đã duyệt
 * 17/11, chỉ dùng để biết từ đã thuộc cấp thấp hơn). Không tạo `Word` mới: mục
 * cần tách dòng theo thanh (只 zhī cạnh 只 zhǐ) hay chưa có `Word` chỉ được báo.
 */
export function planLevelFixes(
  gf: { level: string; readings: Gf0025Reading[] }[],
  words: LeveledReading[],
): LevelFixPlan {
  const plan: LevelFixPlan = {
    corrections: [],
    unlink: [],
    link: [],
    reported: [],
  };
  const rows = words.map((word) => ({ ...word }));
  const key = (hanzi: string, pinyin: string) =>
    `${hanzi}\u0000${compactPinyin(pinyin)}`;
  const rowsByKey = new Map<string, LeveledReading[]>();
  for (const row of rows) {
    const k = key(row.hanzi, row.pinyin);
    rowsByKey.set(k, [...(rowsByKey.get(k) ?? []), row]);
  }
  const missing: { level: string; readings: Gf0025Reading[] }[] = [];
  for (const { level, readings } of gf.slice(1)) {
    const audit = auditReadings(
      readings,
      rows.filter((row) => row.level === level),
    );
    if (audit.ambiguous.length > 0) {
      throw new Error(`Cần chọn tay: ${JSON.stringify(audit.ambiguous)}`);
    }
    for (const fix of audit.corrections) {
      const same = rowsByKey.get(key(fix.hanzi, fix.pinyin)) ?? [];
      if (same.some((row) => row.pinyinTone === fix.to)) {
        throw new Error(`Trùng khoá Word: ${fix.hanzi} ${fix.to}`);
      }
      const row = same.find((r) => r.pinyinTone === fix.from);
      if (row) row.pinyinTone = fix.to;
      plan.corrections.push({ level, ...fix });
    }
    for (const row of rows) {
      if (
        row.level === level &&
        audit.spurious.some(
          (s) =>
            s.hanzi === row.hanzi &&
            s.pinyin === row.pinyin &&
            s.pinyinTone === row.pinyinTone,
        )
      ) {
        // GF0025 có từ này với cách đọc mà CC-CEDICT không có (出血 chūxiě):
        // gỡ thì mất từ khỏi cấp, nên giữ và báo `other_reading`.
        const listed = readings.filter((r) => r.hanzi === row.hanzi);
        if (
          listed.length > 0 &&
          !listed.some((r) => rowsByKey.has(key(r.hanzi, r.pinyin)))
        ) {
          continue;
        }
        const { hanzi, pinyin, pinyinTone } = row;
        plan.unlink.push({ level, hanzi, pinyin, pinyinTone });
        row.level = null;
      }
    }
    missing.push({ level, readings: audit.missing });
  }
  const tonesOf = (k: string, pinyin: string) =>
    new Set(
      gf
        .flatMap((g) => g.readings)
        .filter((r) => key(r.hanzi, r.pinyin) === k)
        .map((r) => toNumberedTones(r.pinyin, pinyin)),
    );
  for (const { level, readings } of missing) {
    const all = gf.find((g) => g.level === level)?.readings ?? [];
    for (const reading of readings) {
      const k = key(reading.hanzi, reading.pinyin);
      const same = rowsByKey.get(k) ?? [];
      const report = (reason: LevelFixPlan['reported'][number]['reason']) =>
        plan.reported.push({
          level,
          gfId: reading.id,
          hanzi: reading.hanzi,
          pinyin: reading.pinyin,
          reason,
        });
      const exact = same.find(
        (row) => row.pinyinTone === toNumberedTones(reading.pinyin, row.pinyin),
      );
      if (exact?.level) {
        report('lower_level');
        continue;
      }
      const otherVariantLeveled = all.some(
        (other) =>
          other.id === reading.id &&
          other !== reading &&
          (rowsByKey.get(key(other.hanzi, other.pinyin)) ?? []).some(
            (row) => row.level !== null,
          ),
      );
      if (otherVariantLeveled) {
        report('variant');
        continue;
      }
      let row = exact;
      if (!row && same.length === 1 && same[0].level === null) {
        const [only] = same;
        const to = toNumberedTones(reading.pinyin, only.pinyin);
        if (to !== null && tonesOf(k, only.pinyin).size === 1) {
          plan.corrections.push({
            level,
            hanzi: only.hanzi,
            pinyin: only.pinyin,
            from: only.pinyinTone,
            to,
            gfId: reading.id,
          });
          only.pinyinTone = to;
          row = only;
        }
      }
      if (!row) {
        report(
          same.length > 0
            ? 'needs_split'
            : rows.some((r) => r.hanzi === reading.hanzi && r.level === level)
              ? 'other_reading'
              : 'no_word',
        );
        continue;
      }
      row.level = level;
      const { hanzi, pinyin, pinyinTone } = row;
      plan.link.push({ level, gfId: reading.id, hanzi, pinyin, pinyinTone });
    }
  }
  return plan;
}

/**
 * Chữ phồn thể còn theo cách đọc cũ sau khi sửa thanh (脏 zāng là 髒, 臟 là zàng), theo CC-CEDICT.
 * 几 sót từ bản sửa HSK1 17/11/2026. `tone` là thanh đã sửa.
 */
export const TRADITIONAL_FIXES: readonly {
  hanzi: string;
  tone: string;
  from: string;
  to: string;
}[] = [
  { hanzi: '几', tone: 'ji3', from: '几', to: '幾' },
  { hanzi: '背', tone: 'bei4', from: '揹', to: '背' },
  { hanzi: '脏', tone: 'zang1', from: '臟', to: '髒' },
  { hanzi: '鲜', tone: 'xian1', from: '尟', to: '鮮' },
  { hanzi: '尽可能', tone: 'jin4 ke3 neng2', from: '儘可能', to: '盡可能' },
  { hanzi: '尽', tone: 'jin4', from: '儘', to: '盡' },
  { hanzi: '杆', tone: 'gan3', from: '杆', to: '桿' },
  { hanzi: '铺', tone: 'pu1', from: '舖', to: '鋪' },
  { hanzi: '趟', tone: 'tang4', from: '䠀', to: '趟' },
  { hanzi: '钻', tone: 'zuan1', from: '鑚', to: '鑽' },
  { hanzi: '斗', tone: 'dou4', from: '斗', to: '鬥' },
];

/** SQL cho `planLevelFixes`: mỗi lệnh chỉ chạy khi giá trị cũ khớp; không thêm, không xoá dòng `Word`. */
export function renderLevelFixSql(plan: LevelFixPlan): string {
  const code = (level: string) => level.replace('-', '_');
  const tone = (value: string | null) =>
    value === null ? 'IS NULL' : `= ${sqlText(value)}`;
  const word = (row: DbWordReading) =>
    `w."hanzi" = ${sqlText(row.hanzi)} AND w."pinyin" = ${sqlText(row.pinyin)} AND w."pinyinTone" ${tone(row.pinyinTone)}`;
  const lines = [
    '-- GĐ4-CLOSE M1.1 (Q180, Q493): HSK2–HSK7_9 theo GF0025-2021: sửa dấu thanh, gỡ cấp của cách đọc',
    '-- hay chữ không thuộc cấp, gán cấp cho Word đã có mà trước đây bỏ sót. Không thêm, không xoá dòng Word.',
    '-- Sinh bởi scripts/dictionary/audit-gf0025-levels.ts; danh sách và người duyệt: docs/content/gf0025-level-audit.md.',
    '-- DB chưa seed từ điển: mọi lệnh không khớp dòng nào.',
    '',
  ];
  // Gỡ trước khi sửa thanh: 圈 juan1 rời HSK4 rồi mới thành juan4 ở HSK7_9.
  for (const u of plan.unlink) {
    lines.push(
      `-- gỡ ${code(u.level)}: ${u.hanzi} ${u.pinyinTone ?? u.pinyin}`,
      `DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = ${sqlText(code(u.level))} AND ${word(u)};`,
    );
  }
  lines.push('');
  for (const c of plan.corrections) {
    lines.push(
      `-- ${c.gfId} ${c.hanzi}: ${c.from ?? 'NULL'} -> ${c.to}`,
      `UPDATE "Word" SET "pinyinTone" = ${sqlText(c.to)}, "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = ${sqlText(c.hanzi)} AND "pinyin" = ${sqlText(c.pinyin)} AND "pinyinTone" ${tone(c.from)};`,
    );
  }
  lines.push('', '-- Chữ phồn thể theo cách đọc vừa sửa (CC-CEDICT).');
  for (const t of TRADITIONAL_FIXES) {
    lines.push(
      `UPDATE "Word" SET "traditional" = ${sqlText(t.to)}, "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = ${sqlText(t.hanzi)} AND "pinyinTone" = ${sqlText(t.tone)} AND "traditional" = ${sqlText(t.from)};`,
    );
  }
  lines.push('');
  for (const l of plan.link) {
    lines.push(
      `-- gán ${code(l.level)}: ${l.gfId} ${l.hanzi} ${l.pinyinTone ?? l.pinyin}`,
      `INSERT INTO "WordLevel" ("wordId", "levelId", "dataSourceId") SELECT w."id", l."id", ds."id" FROM "Word" w JOIN "Level" l ON l."code" = ${sqlText(code(l.level))} LEFT JOIN "DataSource" ds ON ds."code" = ${sqlText(`HSK_WORD_LIST_${code(l.level)}`)} WHERE ${word(l)} ON CONFLICT ("wordId", "levelId") DO NOTHING;`,
    );
  }
  return `${lines.join('\n')}\n`;
}

export type CedictReading = {
  hanzi: string;
  traditional: string;
  tone: string;
  meanings: string[];
};

/** Mục CC-CEDICT (`繁 简 [pin1 yin1] /nghĩa/…/`) theo chữ giản thể. */
export function readingsFromCedict(text: string): Map<string, CedictReading[]> {
  const out = new Map<string, CedictReading[]>();
  for (const line of text.split(/\r?\n/u)) {
    const match = /^(\S+) (\S+) \[([^\]]+)\] \/(.*)\/$/u.exec(line);
    if (!match) continue;
    const [, traditional, hanzi, tone, meanings] = match;
    const bucket = out.get(hanzi) ?? [];
    bucket.push({
      hanzi,
      traditional,
      tone: tone.toLowerCase(),
      meanings: meanings.split('/'),
    });
    out.set(hanzi, bucket);
  }
  return out;
}

export type SplitReading = {
  level: string;
  gfId: string;
  hanzi: string;
  traditional: string;
  pinyin: string;
  /** Cách đọc chưa có dòng `Word`. */
  tone: string;
  /** Dòng đang có, cùng pinyin bỏ dấu; seed cũ gộp nhầm nghĩa của `tone` vào dòng này. */
  baseTone: string;
  meanings: string[];
};

/**
 * Phần `needs_split` mà `planLevelFixes` chỉ báo (Q358: 干 gān / gàn): mỗi cách đọc một dòng `Word`,
 * nghĩa theo đúng mục CC-CEDICT. Mục không có trong CC-CEDICT thì bỏ qua (P6), trả ở `skipped`.
 */
export function planSplitReadings(
  reported: LevelFixPlan['reported'],
  words: readonly DbWordReading[],
  cedict: ReadonlyMap<string, CedictReading[]>,
): { split: SplitReading[]; skipped: LevelFixPlan['reported'] } {
  const split: SplitReading[] = [];
  const skipped: LevelFixPlan['reported'] = [];
  for (const item of reported.filter((r) => r.reason === 'needs_split')) {
    const base = words.find(
      (w) =>
        w.hanzi === item.hanzi &&
        compactPinyin(w.pinyin) === compactPinyin(item.pinyin),
    );
    const tone = base ? toNumberedTones(item.pinyin, base.pinyin) : null;
    const entries = (cedict.get(item.hanzi) ?? []).filter(
      (entry) => entry.tone === tone,
    );
    // `只 只 [zhi1] /variant of 隻|只/` chỉ tới chữ phồn thể của mục chính.
    const target = entries
      .map((e) => /^(?:old )?variant of ([^|[]+)/u.exec(e.meanings[0])?.[1])
      .find(Boolean);
    const main = entries.find((e) => e.traditional === target) ?? entries[0];
    if (!base?.pinyinTone || !tone || !main) skipped.push(item);
    else
      split.push({
        level: item.level,
        gfId: item.gfId,
        hanzi: item.hanzi,
        traditional: main.traditional,
        pinyin: base.pinyin,
        tone,
        baseTone: base.pinyinTone,
        meanings: main.meanings,
      });
  }
  return { split, skipped };
}

/** Một dòng `(VALUES …)` cho mỗi cách đọc trong migration `20261215100000_hsk2_hsk3_reading_split`. */
export function renderSplitRows(split: readonly SplitReading[]): string {
  const list = (items: string[]) => `ARRAY[${items.map(sqlText).join(', ')}]`;
  return split
    .map(
      (s) =>
        `(${[s.hanzi, s.traditional, s.pinyin, s.tone, s.baseTone, s.level.replace('-', '_')].map(sqlText).join(', ')}, ${list(s.meanings)}, ${list(s.meanings.map(normalizeMeaning))})`,
    )
    .join(',\n');
}

/** CSV RFC 4180 tối giản (dấu phẩy, ngoặc kép, `""` thoát), đủ cho `raw/gf0025-hsk1.csv`. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') {
      field += char;
    }
  }
  if (quoted) throw new Error('CSV: ngoặc kép chưa đóng');
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** Đọc `raw/gf0025-hsk1.csv` (cột ID,Simplified,Pinyin,POS,Variants) thành các cách đọc. */
export function readingsFromGfCsv(text: string): Gf0025Reading[] {
  const [header, ...rows] = parseCsv(text);
  if (header.join(',') !== 'ID,Simplified,Pinyin,POS,Variants') {
    throw new Error(`Header CSV không đúng: ${header.join(',')}`);
  }
  return rows.flatMap(([id, simplified, pinyin, , variants]) =>
    expandGfRow({ id, simplified, pinyin, variants }),
  );
}
