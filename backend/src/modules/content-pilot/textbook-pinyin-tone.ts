/**
 * M2.13f 2b-3 (PO 30/11/2026): numbered `pinyinTone` (`ti1 zu2 qiu2`) for a
 * textbook-only Word, derived from the textbook's tone-marked pinyin. One
 * syllable per hanzi; the split must be unique, else `null` (the Word stays
 * draft). Syllable inventory: CC-CEDICT readings seen at least 3 times.
 * PO 01/12/2026 (2b-4): spaces around both fields are ignored; `•` (names) and
 * `《》` (titles) are not counted as hanzi, `•` separates syllables; a 儿 may be
 * the `r` joined to the syllable before it (CC-CEDICT `r5`); `n`, `m` and `ng`
 * are syllables only with a tone mark on the n or m (嗯 `ńg`).
 */
export const SYLLABLES: ReadonlySet<string> = new Set([
  'a',
  'ai',
  'an',
  'ang',
  'ao',
  'ba',
  'bai',
  'ban',
  'bang',
  'bao',
  'bei',
  'ben',
  'beng',
  'bi',
  'bian',
  'biang',
  'biao',
  'bie',
  'bin',
  'bing',
  'bo',
  'bu',
  'ca',
  'cai',
  'can',
  'cang',
  'cao',
  'ce',
  'cen',
  'ceng',
  'cha',
  'chai',
  'chan',
  'chang',
  'chao',
  'che',
  'chen',
  'cheng',
  'chi',
  'chong',
  'chou',
  'chu',
  'chuai',
  'chuan',
  'chuang',
  'chui',
  'chun',
  'chuo',
  'ci',
  'cong',
  'cou',
  'cu',
  'cuan',
  'cui',
  'cun',
  'cuo',
  'da',
  'dai',
  'dan',
  'dang',
  'dao',
  'de',
  'dei',
  'deng',
  'di',
  'dian',
  'diao',
  'die',
  'ding',
  'diu',
  'dong',
  'dou',
  'du',
  'duan',
  'dui',
  'dun',
  'duo',
  'e',
  'ei',
  'en',
  'er',
  'fa',
  'fan',
  'fang',
  'fei',
  'fen',
  'feng',
  'fo',
  'fou',
  'fu',
  'ga',
  'gai',
  'gan',
  'gang',
  'gao',
  'ge',
  'gei',
  'gen',
  'geng',
  'gong',
  'gou',
  'gu',
  'gua',
  'guai',
  'guan',
  'guang',
  'gui',
  'gun',
  'guo',
  'ha',
  'hai',
  'han',
  'hang',
  'hao',
  'he',
  'hei',
  'hen',
  'heng',
  'hong',
  'hou',
  'hu',
  'hua',
  'huai',
  'huan',
  'huang',
  'hui',
  'hun',
  'huo',
  'ji',
  'jia',
  'jian',
  'jiang',
  'jiao',
  'jie',
  'jin',
  'jing',
  'jiong',
  'jiu',
  'ju',
  'juan',
  'jue',
  'jun',
  'ka',
  'kai',
  'kan',
  'kang',
  'kao',
  'ke',
  'kei',
  'ken',
  'keng',
  'kong',
  'kou',
  'ku',
  'kua',
  'kuai',
  'kuan',
  'kuang',
  'kui',
  'kun',
  'kuo',
  'la',
  'lai',
  'lan',
  'lang',
  'lao',
  'le',
  'lei',
  'leng',
  'li',
  'lia',
  'lian',
  'liang',
  'liao',
  'lie',
  'lin',
  'ling',
  'liu',
  'long',
  'lou',
  'lu',
  'luan',
  'lun',
  'luo',
  'lv',
  'lve',
  'ma',
  'mai',
  'man',
  'mang',
  'mao',
  'me',
  'mei',
  'men',
  'meng',
  'mi',
  'mian',
  'miao',
  'mie',
  'min',
  'ming',
  'miu',
  'mo',
  'mou',
  'mu',
  'na',
  'nai',
  'nan',
  'nang',
  'nao',
  'ne',
  'nei',
  'nen',
  'neng',
  'ni',
  'nian',
  'niang',
  'niao',
  'nie',
  'nin',
  'ning',
  'niu',
  'nong',
  'nou',
  'nu',
  'nuan',
  'nuo',
  'nv',
  'nve',
  'o',
  'ou',
  'pa',
  'pai',
  'pan',
  'pang',
  'pao',
  'pei',
  'pen',
  'peng',
  'pi',
  'pian',
  'piao',
  'pie',
  'pin',
  'ping',
  'po',
  'pou',
  'pu',
  'qi',
  'qia',
  'qian',
  'qiang',
  'qiao',
  'qie',
  'qin',
  'qing',
  'qiong',
  'qiu',
  'qu',
  'quan',
  'que',
  'qun',
  'ran',
  'rang',
  'rao',
  're',
  'ren',
  'reng',
  'ri',
  'rong',
  'rou',
  'ru',
  'ruan',
  'rui',
  'run',
  'ruo',
  'sa',
  'sai',
  'san',
  'sang',
  'sao',
  'se',
  'sen',
  'seng',
  'sha',
  'shai',
  'shan',
  'shang',
  'shao',
  'she',
  'shei',
  'shen',
  'sheng',
  'shi',
  'shou',
  'shu',
  'shua',
  'shuai',
  'shuan',
  'shuang',
  'shui',
  'shun',
  'shuo',
  'si',
  'song',
  'sou',
  'su',
  'suan',
  'sui',
  'sun',
  'suo',
  'ta',
  'tai',
  'tan',
  'tang',
  'tao',
  'te',
  'teng',
  'ti',
  'tian',
  'tiao',
  'tie',
  'ting',
  'tong',
  'tou',
  'tu',
  'tuan',
  'tui',
  'tun',
  'tuo',
  'wa',
  'wai',
  'wan',
  'wang',
  'wei',
  'wen',
  'weng',
  'wo',
  'wu',
  'xi',
  'xia',
  'xian',
  'xiang',
  'xiao',
  'xie',
  'xin',
  'xing',
  'xiong',
  'xiu',
  'xu',
  'xuan',
  'xue',
  'xun',
  'ya',
  'yan',
  'yang',
  'yao',
  'ye',
  'yi',
  'yin',
  'ying',
  'yo',
  'yong',
  'you',
  'yu',
  'yuan',
  'yue',
  'yun',
  'za',
  'zai',
  'zan',
  'zang',
  'zao',
  'ze',
  'zei',
  'zen',
  'zeng',
  'zha',
  'zhai',
  'zhan',
  'zhang',
  'zhao',
  'zhe',
  'zhei',
  'zhen',
  'zheng',
  'zhi',
  'zhong',
  'zhou',
  'zhu',
  'zhua',
  'zhuai',
  'zhuan',
  'zhuang',
  'zhui',
  'zhun',
  'zhuo',
  'zi',
  'zong',
  'zou',
  'zu',
  'zuan',
  'zui',
  'zun',
  'zuo',
]);
const TONE_BY_MARK: Readonly<Record<string, number>> = {
  '̄': 1,
  '́': 2,
  '̌': 3,
  '̀': 4,
};
const PURE_HAN = /^\p{Script=Han}+$/u;
const NOT_COUNTED = /[•《》]/gu;
const TONED_NASALS: ReadonlySet<string> = new Set(['n', 'm', 'ng']);

/**
 * What a run of letters can stand for as one hanzi: a listed syllable, the
 * erhua `r` joined to the syllable before it (no written boundary, no tone; it
 * must stand for 儿), or `n`/`m`/`ng` with a tone. Shared with the M3.7
 * dictation grader so both read 哪儿 `nǎr` and 嗯 `ńg` the same way.
 */
export function syllableKind(
  syllable: string,
  toned: boolean,
  joined: boolean,
): 'syllable' | 'erhua' | 'nasal' | null {
  if (SYLLABLES.has(syllable)) return 'syllable';
  if (syllable === 'r' && joined && !toned) return 'erhua';
  if (TONED_NASALS.has(syllable) && toned) return 'nasal';
  return null;
}

export function textbookPinyinTone(
  pinyin: string,
  rawHanzi: string,
): string | null {
  const hanzi = [...rawHanzi.trim().replace(NOT_COUNTED, '')];
  if (!PURE_HAN.test(hanzi.join(''))) return null;
  // letters[i] with the tone marked on it; boundary[i]: a syllable must end before i.
  const letters: string[] = [];
  const tones: Array<number | undefined> = [];
  const boundary = new Set<number>();
  for (const char of pinyin.trim().normalize('NFD').toLowerCase()) {
    if (char in TONE_BY_MARK) {
      if (letters.length === 0 || tones[letters.length - 1] !== undefined) {
        return null;
      }
      tones[letters.length - 1] = TONE_BY_MARK[char];
    } else if (char === '̈') {
      if (letters[letters.length - 1] !== 'u') return null;
      letters[letters.length - 1] = 'v';
    } else if (/[a-z]/u.test(char)) {
      letters.push(char === 'ü' ? 'v' : char);
    } else if (/[\s'’•-]/u.test(char)) {
      boundary.add(letters.length);
    } else {
      return null;
    }
  }
  const n = letters.length;
  if (n === 0) return null;
  // Every unique cut. Only for a `•` name, when the letters allow several, the
  // pinyin rule that an a/o/e syllable inside a word follows `'` breaks the tie
  // (Kǎnèimàn: ka nei man, not kan ei man). Elsewhere a missing `'` in the book
  // must not pick a cut (fāngàn stays draft rather than fan1 gan4).
  const found =
    uniqueCut(letters, tones, boundary, hanzi, false) ??
    (rawHanzi.includes('•')
      ? uniqueCut(letters, tones, boundary, hanzi, true)
      : null);
  if (found === null) return null;
  let start = 0;
  return found
    .map((end) => {
      const marks = tones.slice(start, end).filter((t) => t !== undefined);
      const syllable = letters.slice(start, end).join('').replace(/v/gu, 'u:');
      start = end;
      return marks.length > 1 ? null : `${syllable}${String(marks[0] ?? 5)}`;
    })
    .reduce<string | null>(
      (acc, part) =>
        acc === null || part === null
          ? null
          : acc === ''
            ? part
            : `${acc} ${part}`,
      '',
    );
}

function uniqueCut(
  letters: readonly string[],
  tones: ReadonlyArray<number | undefined>,
  boundary: ReadonlySet<number>,
  hanzi: readonly string[],
  apostropheRule: boolean,
): number[] | null {
  const n = letters.length;
  const want = hanzi.length;
  // ways[end] = up to two ways to cut letters[0..end) into syllables, by count.
  const ways: Array<Map<number, number[][]>> = Array.from(
    { length: n + 1 },
    () => new Map<number, number[][]>(),
  );
  ways[0].set(0, [[]]);
  for (let end = 1; end <= n; end += 1) {
    for (let start = Math.max(0, end - 6); start < end; start += 1) {
      const syllable = letters.slice(start, end).join('');
      const kind = syllableKind(
        syllable,
        tones[start] !== undefined,
        start > 0 && !boundary.has(start),
      );
      if (kind === null) continue;
      const erhua = kind === 'erhua';
      if (
        apostropheRule &&
        start > 0 &&
        !boundary.has(start) &&
        /^[aoe]/u.test(syllable)
      ) {
        continue;
      }
      // A written boundary inside the syllable is not allowed.
      let crosses = false;
      for (let i = start + 1; i < end; i += 1)
        if (boundary.has(i)) crosses = true;
      if (crosses) continue;
      for (const [count, paths] of ways[start]) {
        if (count + 1 > want) continue;
        if (erhua && hanzi[count] !== '儿') continue;
        const list = ways[end].get(count + 1) ?? [];
        for (const path of paths) {
          if (list.length > 1) break;
          list.push([...path, end]);
        }
        ways[end].set(count + 1, list);
      }
    }
  }
  const found = ways[n].get(want) ?? [];
  return found.length === 1 ? found[0] : null;
}
