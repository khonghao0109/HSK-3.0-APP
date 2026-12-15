import { parseExpectedPinyin } from '../../common/utils/dictation-pinyin';

/**
 * Q508: what Kokoro v1.1-zh reads. The model takes Zhuyin-like phones, tone numbers, `/` between
 * words and ASCII punctuation; the table is the one it was trained with:
 * https://github.com/hexgrad/misaki/blob/main/misaki/zh_frontend.py (ZH_MAP)
 */
const INITIALS: Readonly<Record<string, string>> = {
  b: 'ㄅ',
  p: 'ㄆ',
  m: 'ㄇ',
  f: 'ㄈ',
  d: 'ㄉ',
  t: 'ㄊ',
  n: 'ㄋ',
  l: 'ㄌ',
  g: 'ㄍ',
  k: 'ㄎ',
  h: 'ㄏ',
  j: 'ㄐ',
  q: 'ㄑ',
  x: 'ㄒ',
  zh: 'ㄓ',
  ch: 'ㄔ',
  sh: 'ㄕ',
  r: 'ㄖ',
  z: 'ㄗ',
  c: 'ㄘ',
  s: 'ㄙ',
};
/** Finals in full: `ii` after z c s, `iii` after zh ch sh r, `v` for ü. */
const FINALS: Readonly<Record<string, string>> = {
  a: 'ㄚ',
  o: 'ㄛ',
  e: 'ㄜ',
  ie: 'ㄝ',
  ai: 'ㄞ',
  ei: 'ㄟ',
  ao: 'ㄠ',
  ou: 'ㄡ',
  an: 'ㄢ',
  en: 'ㄣ',
  ang: 'ㄤ',
  eng: 'ㄥ',
  er: 'ㄦ',
  i: 'ㄧ',
  u: 'ㄨ',
  v: 'ㄩ',
  ii: 'ㄭ',
  iii: '十',
  ve: '月',
  ia: '压',
  ian: '言',
  iang: '阳',
  iao: '要',
  in: '阴',
  ing: '应',
  iong: '用',
  iou: '又',
  ong: '中',
  ua: '穵',
  uai: '外',
  uan: '万',
  uang: '王',
  uei: '为',
  uen: '文',
  ueng: '瓮',
  uo: '我',
  van: '元',
  vn: '云',
};
const PUNCTUATION: Readonly<Record<string, string>> = {
  '，': ',',
  '、': ',',
  '。': '.',
  '！': '!',
  '？': '?',
  '；': ';',
  '：': ':',
};
const HAN = /\p{Script=Han}/u;

/** `null` when the letters are not a Mandarin syllable. */
function syllablePhones(base: string): string[] | null {
  const match = /^([zcs]h|[bpmfdtnlgkhjqxrzcs]?)(.*)$/u.exec(base);
  if (match === null) return null;
  const [, initial, rest] = match;
  let final = rest;
  if (initial === '') {
    if (/^yu/u.test(rest)) final = `v${rest.slice(2)}`;
    else if (rest === 'you') final = 'iou';
    else if (/^yi/u.test(rest)) final = rest.slice(1);
    else if (rest.startsWith('y')) final = `i${rest.slice(1)}`;
    else if (rest === 'wu') final = 'u';
    else if (rest === 'wei') final = 'uei';
    else if (rest === 'wen') final = 'uen';
    else if (rest.startsWith('w')) final = `u${rest.slice(1)}`;
    else if (!/^[aoe]/u.test(rest)) return null;
  } else {
    if (rest === 'i' && /^[zcs]$/u.test(initial)) final = 'ii';
    else if (rest === 'i' && /^(?:[zcs]h|r)$/u.test(initial)) final = 'iii';
    else if (/^[jqx]$/u.test(initial) && rest.startsWith('u'))
      final = `v${rest.slice(1)}`;
    else if (rest === 'ui') final = 'uei';
    else if (rest === 'iu') final = 'iou';
    else if (rest === 'un') final = 'uen';
  }
  const phone = FINALS[final];
  if (phone === undefined) return null;
  return initial === '' ? [phone] : [INITIALS[initial], phone];
}

/**
 * The model's tokens for a text read as `pinyinTone`: numbered syllables as they are said (after
 * tone sandhi), a space between words, `nar3` for 儿化. Throws when the two do not fit, because a
 * character without a reading would be read by guess, or not at all.
 */
export function kokoroPhones(text: string, pinyinTone: string): string[] {
  const syllables = pinyinTone
    .trim()
    .split(/\s+/u)
    .flatMap((word) => {
      const parts = word.match(/[a-z]+[1-5]/gu) ?? [];
      if (parts.join('') !== word)
        throw new Error(`"${word}" không phải pinyin kèm số thanh`);
      return parts.map((part, i) => ({ part, startsWord: i === 0 }));
    });
  const chars = [...text.trim()];
  const tokens: string[] = [];
  let next = 0;
  for (let i = 0; i < chars.length; i += 1) {
    const char = chars[i];
    if (!HAN.test(char)) {
      const mark = PUNCTUATION[char];
      if (mark === undefined)
        throw new Error(`"${char}" không đọc được, viết bằng chữ Hán`);
      tokens.push(mark);
      if (i < chars.length - 1) tokens.push(' ');
      continue;
    }
    if (next === syllables.length) throw new Error(`"${char}" thiếu cách đọc`);
    const { part, startsWord } = syllables[next];
    next += 1;
    const tone = part.slice(-1);
    const letters = part.slice(0, -1);
    const erhua = letters !== 'er' && letters.endsWith('r');
    const phones = syllablePhones(erhua ? letters.slice(0, -1) : letters);
    if (phones === null) throw new Error(`"${part}" không phải âm tiết`);
    if (erhua) {
      i += 1;
      if (chars[i] !== '儿')
        throw new Error(`"${part}" là 儿化 nhưng sau "${char}" không có 儿`);
    }
    if (startsWord && i > 0 && HAN.test(chars[i - (erhua ? 2 : 1)] ?? ''))
      tokens.push('/');
    tokens.push(...phones, ...(erhua ? ['R'] : []), tone);
  }
  if (next < syllables.length)
    throw new Error(`thừa cách đọc "${syllables[next].part}"`);
  return tokens;
}

const DIGITS = '零〇一二三四五六七八九';

/**
 * The `pinyinTone` of a text from its reviewed pinyin: tone sandhi of 一, 不 and third tones, which
 * the model does not do by itself. The spaces of the pinyin stay as word breaks.
 */
export function spokenPinyin(text: string, pinyin: string): string {
  const parsed = parseExpectedPinyin(pinyin, text);
  if (parsed === null)
    throw new Error(`pinyin "${pinyin}" không khớp "${text}"`);
  const chars = [...text];
  const han = chars.flatMap((char, at) =>
    HAN.test(char) ? [{ char, at }] : [],
  );
  const said = parsed.map(({ base, tone }, i) => ({ base, tone, ...han[i] }));

  // Word of each syllable, from the spaces of the pinyin.
  const words: number[] = [];
  pinyin.split(/\s+/u).forEach((word, index) => {
    let letters = word
      .normalize('NFD')
      .toLowerCase()
      .replace(/ü/gu, 'v')
      .replace(/[^a-z]/gu, '').length;
    while (letters > 0) {
      letters -= said[words.length].base.length;
      words.push(index);
    }
  });

  // Tone said right after each syllable; none across punctuation. 儿化 has no tone of its own.
  const follower = (i: number): number | undefined => {
    if (said[i + 1]?.at !== said[i].at + 1) return undefined;
    return said[i + 1].base === 'r' ? follower(i + 1) : said[i + 1].tone;
  };
  const followers = said.map((_, i) => follower(i));
  said.forEach((syllable, i) => {
    const after = followers[i];
    if (after === undefined) return;
    if (syllable.tone === 3 && after === 3) syllable.tone = 2;
    if (syllable.char === '不' && syllable.tone === 4 && after === 4)
      syllable.tone = 2;
    if (syllable.char === '一' && syllable.tone === 1) {
      const endsWord = words[i - 1] === words[i] && words[i + 1] !== words[i];
      const number =
        endsWord ||
        `${DIGITS}十第`.includes(said[i - 1]?.char ?? ' ') ||
        `${DIGITS}月号`.includes(said[i + 1].char);
      // 一个: 个 is neutral here but a fourth tone underneath.
      if (!number) syllable.tone = after === 4 || after === 5 ? 2 : 4;
    }
  });

  return said
    .map(({ base, tone }, i) => {
      if (base === 'r') return '';
      const erhua = said[i + 1]?.base === 'r' ? 'r' : '';
      const space = i > 0 && words[i] !== words[i - 1] ? ' ' : '';
      return `${space}${base}${erhua}${tone}`;
    })
    .join('');
}
