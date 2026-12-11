// M7.5a (Q365, TL review N4): the source of medians-pack.ts, credited under the handwriting pad.
import type { StrokeSource } from '../learn/stroke-data';

/** Where the packed medians come from: the backend's MAKEMEAHANZI_GRAPHICS data source, credited as Q365 asks. */
export const MEDIANS_SOURCE: StrokeSource = {
  code: 'MAKEMEAHANZI_GRAPHICS',
  name: 'Make Me a Hanzi – dữ liệu nét chữ (graphics.txt)',
  license: 'Arphic Public License',
  attribution: 'Make Me a Hanzi (Shaunak Kishore), từ font Arphic PL KaitiM GB / Arphic PL UKai của Arphic Technology Co., Ltd.',
  referenceUrl: 'https://github.com/skishore/makemeahanzi',
};
