import { createHash } from 'node:crypto';

/**
 * M3.4d (Q493): approved Hán Việt readings. A lot is a TSV (`key<TAB>readings`) whose header names who drafted it, who
 * reviewed it and when, and the sha256 of its rows: a row changed after the review is refused. `-` is a character nobody
 * could confirm; it is not imported.
 */
export type HanVietLotMeta = {
  title: string;
  drafter: string;
  reviewer: string;
  reviewedAt: string;
};

export type HanVietLot = {
  meta: HanVietLotMeta;
  sha256: string;
  /** Character (or radical code) -> its readings, the usual one first. */
  readings: Map<string, string[]>;
};

const UNCONFIRMED = '-';
const READING = /^\p{Ll}+(?: \p{Ll}+)*$/u;
/** The tone mark sits on ă, â, ê, ô, ơ or ư when the syllable has one: `hoặc`, never `họăc`. */
const MISPLACED_TONE =
  /[\u0300\u0301\u0303\u0309\u0323]\p{Ll}[\u0302\u0306\u031b](?![\u0300\u0301\u0303\u0309\u0323])/u;
const sha256 = (text: string) =>
  createHash('sha256').update(text).digest('hex');

function checkReadings(key: string, readings: readonly string[]): void {
  if (
    new Set(readings).size !== readings.length ||
    !readings.every(
      (r) =>
        READING.test(r) &&
        r === r.normalize('NFC') &&
        !MISPLACED_TONE.test(r.normalize('NFD')),
    )
  )
    throw new Error(`${key}: âm Hán Việt sai định dạng: ${readings.join('|')}`);
}

export function formatHanVietLot(
  meta: HanVietLotMeta,
  rows: readonly (readonly [string, readonly string[]])[],
): string {
  for (const [key, readings] of rows) checkReadings(key, readings);
  const body = rows
    .map(([key, readings]) => `${key}\t${readings.join(', ') || UNCONFIRMED}\n`)
    .join('');
  return [
    `# title: ${meta.title}`,
    `# drafter: ${meta.drafter}`,
    `# reviewer: ${meta.reviewer}`,
    `# reviewed-at: ${meta.reviewedAt}`,
    `# sha256: ${sha256(body)}`,
    body,
  ].join('\n');
}

/** The header and the rows of a reviewed file; throws when the rows are not the ones that were reviewed. */
export function parseReviewed(text: string): {
  meta: HanVietLotMeta;
  sha256: string;
  body: string;
} {
  const header = new Map<string, string>();
  let at = 0;
  while (text.startsWith('# ', at)) {
    const end = text.indexOf('\n', at);
    const [, name, value] =
      /^# ([a-z0-9-]+): (.+)$/u.exec(text.slice(at, end)) ?? [];
    if (!name) throw new Error('Tệp duyệt có dòng đầu sai định dạng');
    header.set(name, value);
    at = end + 1;
  }
  const body = text.slice(at);
  const field = (name: string): string => {
    const value = header.get(name);
    if (!value) throw new Error(`Tệp duyệt thiếu "${name}"`);
    return value;
  };
  const meta: HanVietLotMeta = {
    title: field('title'),
    drafter: field('drafter'),
    reviewer: field('reviewer'),
    reviewedAt: field('reviewed-at'),
  };
  if (meta.reviewer === meta.drafter)
    throw new Error(`${meta.title}: người duyệt phải khác người soạn (Q493)`);
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(meta.reviewedAt))
    throw new Error(`${meta.title}: ngày duyệt phải là YYYY-MM-DD`);
  const digest = sha256(body);
  if (digest !== field('sha256'))
    throw new Error(
      `${meta.title}: nội dung có sha256 ${digest}, khác bản đã duyệt`,
    );
  return { meta, sha256: digest, body };
}

export function parseHanVietLot(text: string): HanVietLot {
  const { meta, sha256: digest, body } = parseReviewed(text);
  const readings = new Map<string, string[]>();
  for (const line of body.split('\n')) {
    if (line === '') continue;
    const [key, cell, ...rest] = line.split('\t');
    if (cell === undefined || rest.length > 0 || readings.has(key))
      throw new Error(`${meta.title}: dòng sai hoặc trùng: ${line}`);
    const values = cell === UNCONFIRMED ? [] : cell.split(', ');
    checkReadings(key, values);
    readings.set(key, values);
  }
  return { meta, sha256: digest, readings };
}

/**
 * "học sinh" for 学生, only when every character of the word has exactly one approved reading. A character with
 * several readings, none, or anything that is not in the lots gives null: the word is left blank rather than guessed.
 */
export function composeWordHanViet(
  hanzi: string,
  readings: ReadonlyMap<string, readonly string[]>,
): string | null {
  const parts: string[] = [];
  for (const char of hanzi) {
    const own = readings.get(char);
    if (own?.length !== 1) return null;
    parts.push(own[0]);
  }
  return parts.length > 0 ? parts.join(' ') : null;
}
