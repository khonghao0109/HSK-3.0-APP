/** Pinyin and meaning display rules, ported from web learner-dictionary/dictionary-display.ts (M7.7b Pha 2c). */
type Meaning = { vi: string | null };

/** Q324: the non-empty Vietnamese meanings, in the API order. */
export function vietnameseMeanings(meanings: readonly Meaning[]): string[] {
  return meanings
    .map((meaning) => meaning.vi?.trim() ?? '')
    .filter((vi) => vi !== '');
}

/** Q70: a result row shows the first Vietnamese meaning; never English (Q65). */
export function firstVietnamese(meanings: readonly Meaning[]): string | null {
  return vietnameseMeanings(meanings)[0] ?? null;
}

/** Q70: the word page joins every Vietnamese meaning with "; ". */
export function allVietnamese(meanings: readonly Meaning[]): string | null {
  const all = vietnameseMeanings(meanings);
  return all.length ? all.join('; ') : null;
}

export function displayPinyin(word: { pinyin: string; pinyinTone: string | null }): string {
  return joinWordPinyin(numberedToToneMarks(word.pinyinTone ?? word.pinyin));
}

const SYLLABLE = /^[A-Za-zÀ-ɏ\u0300-\u036f]+$/u;
const VOWEL_START = /^[aoeāáǎàōóǒòēéěè]/u;
const TONE_MARK = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜĀÁǍÀĒÉĚÈĪÍǏÌŌÓǑÒŪÚǓÙǕǗǙǛ]/gu;
const CAPITAL_START = /^[A-ZĀÁǍÀĒÉĚÈĪÍǏÌŌÓǑÒŪÚǓÙǕǗǙǛ]/u;

/** One dictionary word is written as one pinyin word (GB/T 16159-2012, Q354); text that is not plain syllables stays as sent. */
function joinWordPinyin(pinyin: string): string {
  const syllables = pinyin.trim().split(/\s+/u);
  if (
    syllables.length < 2 ||
    syllables.length > 4 ||
    !syllables.every((s) => SYLLABLE.test(s)) ||
    syllables.some((s) => /^[A-Z]+$/u.test(s)) ||
    // Already written word by word ("cèshì cídiǎn"): a part with two tone
    // marks is a whole word, not a syllable.
    syllables.some((s) => (s.match(TONE_MARK)?.length ?? 0) > 1)
  ) {
    return pinyin;
  }
  if (syllables.length === 4) {
    return `${joinSyllables(syllables.slice(0, 2))} ${joinSyllables(syllables.slice(2))}`;
  }
  return joinSyllables(syllables);
}

function joinSyllables(syllables: readonly string[]): string {
  let out = syllables[0] ?? '';
  for (const syllable of syllables.slice(1)) {
    if (CAPITAL_START.test(syllable)) out += ` ${syllable}`;
    else if (VOWEL_START.test(syllable.toLowerCase())) out += `'${syllable}`;
    else out += syllable;
  }
  return out;
}

const MARKS: Record<string, string> = {
  a: 'āáǎà',
  e: 'ēéěè',
  i: 'īíǐì',
  o: 'ōóǒò',
  u: 'ūúǔù',
  ü: 'ǖǘǚǜ',
  A: 'ĀÁǍÀ',
  E: 'ĒÉĚÈ',
  I: 'ĪÍǏÌ',
  O: 'ŌÓǑÒ',
  U: 'ŪÚǓÙ',
  Ü: 'ǕǗǙǛ',
};

function markSyllable(syllable: string): string {
  const tone = Number(syllable.slice(-1));
  const body = syllable
    .slice(0, -1)
    .replace(/u:|v/gu, 'ü')
    .replace(/U:|V/gu, 'Ü');
  if (tone < 1 || tone > 4) return body;
  const lower = body.toLowerCase();
  // Standard rule: a or e takes the mark, "ou" marks the o, else the last vowel.
  let at = lower.search(/[ae]/u);
  if (at < 0) at = lower.indexOf('ou');
  if (at < 0) {
    for (let index = lower.length - 1; index >= 0; index -= 1) {
      if ('iouü'.includes(lower.charAt(index))) {
        at = index;
        break;
      }
    }
  }
  const marks = at < 0 ? undefined : MARKS[body.charAt(at)];
  if (!marks) return body;
  return body.slice(0, at) + marks.charAt(tone - 1) + body.slice(at + 1);
}

/** "xie4 xie5" -> "xiè xie"; text without tone numbers is returned unchanged. */
export function numberedToToneMarks(pinyin: string): string {
  return pinyin.replace(/[A-Za-züÜ:]+[0-5]/gu, markSyllable);
}
