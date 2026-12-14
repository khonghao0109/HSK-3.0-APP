import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { measureWordsOf, parseCedictMeasureWords } from './measure-words';

const CEDICT = [
  '# comment',
  '上級 上级 [shang4 ji2] /higher authorities/CL:個|个[ge4]/',
  '書 书 [shu1] /book/letter/CL:本[ben3],冊|册[ce4],部[bu4]/',
  '貓 猫 [mao1] /cat (CL:隻|只[zhi1])/(dialect) to hide oneself/(loanword) (coll.) modem/',
  '望遠鏡 望远镜 [wang4 yuan3 jing4] /telescope (CL:部[bu4]); binoculars (CL:副[fu4])/',
  '紙 纸 [zhi3] /paper (CL:張|张[zhang1],沓[da2])/',
  '貓 猫 [mao2] /used in 貓腰|猫腰[mao2 yao1]/',
  '東西 东西 [dong1 xi1] /east and west/',
  '東西 东西 [dong1 xi5] /thing/CL:個|个[ge4],件[jian4]/',
  '好 好 [hao3] /good/',
].join('\n');

describe('CC-CEDICT measure words (M2.9b, Q494)', () => {
  const entries = parseCedictMeasureWords(CEDICT);
  const of = (hanzi: string, pinyin: string, pinyinTone: string | null) =>
    measureWordsOf({ hanzi, pinyin, pinyinTone }, entries).map(
      (m) => `${m.hanzi} ${m.pinyinTone}`,
    );

  it('reads the simplified form, the tone and the order of every CL: item', () => {
    expect(of('书', 'shu', 'shu1')).toEqual(['本 ben3', '册 ce4', '部 bu4']);
    expect(of('上级', 'shang ji', 'shang4 ji2')).toEqual(['个 ge4']);
  });

  it('reads CL: notes inside a sense, also several in one line', () => {
    expect(of('望远镜', 'wang yuan jing', 'wang4 yuan3 jing4')).toEqual([
      '部 bu4',
      '副 fu4',
    ]);
    expect(of('纸', 'zhi', 'zhi3')).toEqual(['张 zhang1', '沓 da2']);
  });

  it('reads every CL: item of the CC-CEDICT file in the repo', () => {
    const text = readFileSync(
      join(__dirname, '../../../scripts/dictionary/raw/cedict_ts.u8'),
      'utf8',
    );
    const lines = text
      .split('\n')
      .filter((line) => !line.startsWith('#') && line.includes('CL:'));
    const unread = lines.filter(
      (line) =>
        ![...parseCedictMeasureWords(line).values()].some((own) =>
          own.some((entry) => entry.measureWords.length > 0),
        ),
    );
    expect(lines.length).toBeGreaterThan(1500);
    expect(unread).toEqual([]);
  });

  it('takes the entry with the tones of the word', () => {
    expect(of('猫', 'mao', 'mao1')).toEqual(['只 zhi1']);
    expect(of('猫', 'mao', 'mao2')).toEqual([]);
    expect(of('东西', 'dong xi', 'dong1 xi5')).toEqual(['个 ge4', '件 jian4']);
  });

  it('falls back to the toneless reading only when the word has no tones or CC-CEDICT writes them otherwise', () => {
    expect(of('书', 'shu', null)).toHaveLength(3);
    expect(of('书', 'shu', 'shu5')).toHaveLength(3);
    expect(of('书', 'xie', 'xie3')).toEqual([]);
  });

  it('gives nothing for a word without CL:', () => {
    expect(of('好', 'hao', 'hao3')).toEqual([]);
  });
});
