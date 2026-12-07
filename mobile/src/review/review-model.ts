/** Rules of the review screens, ported from web learner-review (Q260–Q266, Q276). */
import { allVietnamese, displayPinyin } from '../learn/pinyin';

export type ReviewGrade = 'again' | 'hard' | 'good' | 'easy';

/** R5: the four buttons, in screen order. */
export const REVIEW_GRADES: readonly { grade: ReviewGrade; label: string }[] = [
  { grade: 'again', label: 'Chưa nhớ' },
  { grade: 'hard', label: 'Khó' },
  { grade: 'good', label: 'Tốt' },
  { grade: 'easy', label: 'Dễ' },
];

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Q261: from the server's preview, units floored; under one minute still reads "1 phút". */
export function intervalLabel(dueAt: string, now: number): string {
  const diff = Date.parse(dueAt) - now;
  if (!(diff >= HOUR)) return `${Math.max(1, Math.floor(diff / MINUTE) || 1)} phút`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)} giờ`;
  if (diff < 30 * DAY) return `${Math.floor(diff / DAY)} ngày`;
  return `${Math.floor(diff / (30 * DAY))} tháng`;
}

/** Q263: from the summed review time. */
export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)} phút ${seconds % 60} giây`;
}

/** Q262: the API takes an integer `durationMs` in 0–600000. */
export function clampDurationMs(ms: number): number {
  if (!Number.isFinite(ms)) return 0;
  return Math.min(600_000, Math.max(0, Math.round(ms)));
}

export type GradeFailureAction = 'skip' | 'expired' | 'retry' | 'unauthorized' | 'error';

/** Q262: what a failed grade leads to. `status` 0 is no answer; `retry` resends with the same key. */
export function gradeFailureAction(status: number, code: string | null): GradeFailureAction {
  if (code === 'REVIEW_CARD_ALREADY_REVIEWED' || code === 'REVIEW_CARD_UNAVAILABLE') return 'skip';
  if (code === 'REVIEW_SESSION_EXPIRED' || code === 'REVIEW_SESSION_NOT_ACTIVE' || status === 404) return 'expired';
  if (status === 0 || status >= 500) return 'retry';
  if (status === 401 || status === 403) return 'unauthorized';
  return 'error';
}

type CardWord = {
  hanzi: string;
  pinyin: string;
  pinyinTone: string | null;
  example: string | null;
  meanings: readonly { order: number; vi: string | null; en: string | null }[];
};

/** Q260: Vietnamese meanings joined, English when there is none (credited as CC-CEDICT, Q196). */
export function reviewCardView(word: CardWord) {
  const ordered = [...word.meanings].sort((a, b) => a.order - b.order);
  const vietnamese = allVietnamese(ordered);
  const english = ordered
    .map((meaning) => meaning.en?.trim() ?? '')
    .filter(Boolean)
    .join('; ');
  return {
    hanzi: word.hanzi,
    pinyin: displayPinyin(word),
    meaning: vietnamese ?? english,
    english: vietnamese === null && english !== '',
    example: word.example,
  };
}

/** Q260: "x / N", x = graded + 1, never past N. */
export const progressCounter = (reviewed: number, planned: number) => `${Math.min(reviewed + 1, planned)} / ${planned}`;

export const retentionText = (percent: number | null) => (percent === null ? '—' : `${percent}%`);

/** Q276: `dd/mm/yyyy` of an instant in the learner's timezone, not the phone's. */
export function sessionDate(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone }).formatToParts(new Date(iso));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? '';
  return `${part('day')}/${part('month')}/${part('year')}`;
}

/** Mockup legend: 1–10, 11–20, 21–30, 31–40, trên 40 thẻ. */
const LEVEL_LABELS = ['', '1–10', '11–20', '21–30', '31–40', 'trên 40'];

export const calendarLevel = (reviewed: number) => (reviewed <= 0 ? 0 : Math.min(5, Math.ceil(reviewed / 10)));

export type CalendarCell = { day: number; out: boolean; reviewed: number };

/** Monday-first weeks of the month, padded with the neighbour months' days. `date`s are already local. */
export function calendarWeeks(calendar: readonly { date: string; reviewed: number }[]): CalendarCell[][] {
  const first = calendar[0]?.date;
  if (!first) return [];
  const year = Number(first.slice(0, 4));
  const month = Number(first.slice(5, 7));
  const lead = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const previousDays = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();
  const cells: CalendarCell[] = Array.from({ length: lead }, (_, i) => ({ day: previousDays - lead + i + 1, out: true, reviewed: 0 }));
  for (const entry of calendar) cells.push({ day: Number(entry.date.slice(8, 10)), out: false, reviewed: entry.reviewed });
  for (let next = 1; cells.length % 7 !== 0; next += 1) cells.push({ day: next, out: true, reviewed: 0 });
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}

export const monthLabel = (date: string) => `Tháng ${Number(date.slice(5, 7))}, ${date.slice(0, 4)}`;

export function dayLabel(day: number, month: number, reviewed: number): string {
  const level = calendarLevel(reviewed);
  return `${day} tháng ${month}: ${level === 0 ? 'không ôn' : `ôn ${LEVEL_LABELS[level]} thẻ`}`;
}
