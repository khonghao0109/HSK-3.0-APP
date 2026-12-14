import type { LearningPurpose, Level } from '../api/onboarding-contract';

export const PURPOSES: { value: LearningPurpose; label: string }[] = [
  { value: 'communication', label: 'Giao tiếp' },
  { value: 'study_abroad', label: 'Du học' },
  { value: 'hsk_exam', label: 'Thi HSK' },
  { value: 'work', label: 'Công việc' },
];

export const BANDS: { band: number; label: string; words: string }[] = [
  { band: 1, label: 'HSK 1', words: '~ 500 từ' },
  { band: 2, label: 'HSK 2', words: '~ 1.272 từ' },
  { band: 3, label: 'HSK 3', words: '~ 2.245 từ' },
  { band: 4, label: 'HSK 4', words: '~ 3.245 từ' },
  { band: 5, label: 'HSK 5', words: '~ 4.316 từ' },
  { band: 6, label: 'HSK 6', words: '~ 5.456 từ' },
  { band: 7, label: 'HSK 7–9', words: '~ 11.092 từ (chung cấp 7–9)' },
];

export const isPurpose = (value: unknown): value is LearningPurpose =>
  PURPOSES.some((p) => p.value === value);

/** Q503: a saved or linked band without lessons moves to the nearest lower one offered, else the first. */
export const offeredBand = (bands: number[], band: number) =>
  bands.includes(band) ? band : (bands.filter((b) => b < band).at(-1) ?? bands[0] ?? band);

/** Level whose band range holds `band`; null = that band has no level yet. */
export const levelForBand = (levels: Level[], band: number) =>
  levels.find((level) => band >= level.minBand && band <= level.maxBand) ?? null;
