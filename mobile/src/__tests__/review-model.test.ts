/** Rules of the review screens (web review-model.ts and review-overview-model.ts), M7.7c Pha D. */
import {
  REVIEW_GRADES,
  calendarLevel,
  calendarWeeks,
  dayLabel,
  monthLabel,
  clampDurationMs,
  formatDuration,
  gradeFailureAction,
  intervalLabel,
  progressCounter,
  retentionText,
  reviewCardView,
  sessionDate,
} from '../review/review-model';

const now = Date.parse('2026-12-07T08:00:00.000Z');
const later = (ms: number) => new Date(now + ms).toISOString();
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

describe('the four grades (R5)', () => {
  it('are in screen order with their words', () => {
    expect(REVIEW_GRADES.map((entry) => [entry.grade, entry.label])).toEqual([
      ['again', 'Chưa nhớ'],
      ['hard', 'Khó'],
      ['good', 'Tốt'],
      ['easy', 'Dễ'],
    ]);
  });
});

describe('the next-review label of a button (Q261)', () => {
  it.each([
    [-MINUTE, '1 phút'],
    [30_000, '1 phút'],
    [10 * MINUTE, '10 phút'],
    [59 * MINUTE + 59_000, '59 phút'],
    [60 * MINUTE, '1 giờ'],
    [DAY - 1, '23 giờ'],
    [DAY, '1 ngày'],
    [29 * DAY, '29 ngày'],
    [30 * DAY, '1 tháng'],
    [75 * DAY, '2 tháng'],
  ])('%i ms ahead → %s', (ahead, label) => expect(intervalLabel(later(ahead), now)).toBe(label));
});

describe('time and progress', () => {
  it('writes a duration as minutes and seconds (Q263)', () => {
    expect(formatDuration(0)).toBe('0 phút 0 giây');
    expect(formatDuration(125_400)).toBe('2 phút 5 giây');
  });

  it.each([
    [-5, 0],
    [1234.6, 1235],
    [900_000, 600_000],
    [Number.NaN, 0],
  ])('clamps a card time of %d to what the API takes', (ms, sent) => expect(clampDurationMs(ms)).toBe(sent));

  it('counts the card on screen, never past the total (Q260)', () => {
    expect(progressCounter(0, 6)).toBe('1 / 6');
    expect(progressCounter(6, 6)).toBe('6 / 6');
  });

  it('says the retention, or a dash when nothing was graded', () => {
    expect(retentionText(67)).toBe('67%');
    expect(retentionText(null)).toBe('—');
  });

  it('writes a session date in the learner’s timezone, not the phone’s (Q276)', () => {
    expect(sessionDate('2026-11-12T20:30:00.000Z', 'Asia/Ho_Chi_Minh')).toBe('13/11/2026');
    expect(sessionDate('2026-11-12T20:30:00.000Z', 'America/New_York')).toBe('12/11/2026');
  });
});

describe('what a failed grade means (Q262)', () => {
  it.each([
    [409, 'REVIEW_CARD_ALREADY_REVIEWED', 'skip'],
    [409, 'REVIEW_CARD_UNAVAILABLE', 'skip'],
    [409, 'REVIEW_SESSION_EXPIRED', 'expired'],
    [409, 'REVIEW_SESSION_NOT_ACTIVE', 'expired'],
    [404, 'REVIEW_SESSION_NOT_FOUND', 'expired'],
    [0, null, 'retry'],
    [500, null, 'retry'],
    [503, 'SERVICE_UNAVAILABLE', 'retry'],
    [401, 'UNAUTHORIZED', 'unauthorized'],
    [429, 'TOO_MANY_REQUESTS', 'error'],
    [409, 'CONFLICT', 'error'],
  ])('%i %s → %s', (status, code, action) => expect(gradeFailureAction(status, code)).toBe(action));
});

describe('the faces of a card (Q260)', () => {
  const word = {
    hanzi: '学习',
    pinyin: 'xue2 xi2',
    pinyinTone: 'xue2 xi2',
    example: '我学习中文。',
    meanings: [
      { order: 2, en: 'to learn', vi: 'học hỏi' },
      { order: 1, en: 'to study', vi: ' học tập ' },
    ],
  };

  it('joins the Vietnamese meanings in their order and shows tone marks', () => {
    expect(reviewCardView(word)).toEqual({ hanzi: '学习', pinyin: 'xuéxí', meaning: 'học tập; học hỏi', english: false, example: '我学习中文。' });
  });

  it('falls back to English when there is no Vietnamese, and says it is English (Q196)', () => {
    const view = reviewCardView({ ...word, meanings: [{ order: 1, en: ' to study ', vi: '  ' }] });
    expect(view).toMatchObject({ meaning: 'to study', english: true });
  });

  it('is empty-handed without any meaning', () => {
    expect(reviewCardView({ ...word, meanings: [] })).toMatchObject({ meaning: '', english: false });
  });
});

describe('the month of the overview (web review-overview-model.ts)', () => {
  const december = Array.from({ length: 31 }, (_, day) => ({ date: `2026-12-${String(day + 1).padStart(2, '0')}`, reviewed: day === 0 ? 41 : 0 }));

  it.each([
    [0, 0],
    [1, 1],
    [10, 1],
    [11, 2],
    [40, 4],
    [400, 5],
  ])('%i cards → shade %i', (reviewed, level) => expect(calendarLevel(reviewed)).toBe(level));

  it('lays out Monday-first weeks, padded with the neighbour months', () => {
    const weeks = calendarWeeks(december);
    // 1 December 2026 is a Tuesday: one day of November before it.
    expect(weeks[0]!.map((cell) => [cell.day, cell.out])).toEqual([[30, true], [1, false], [2, false], [3, false], [4, false], [5, false], [6, false]]);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    expect(weeks.at(-1)!.at(-1)).toMatchObject({ out: true });
    expect(calendarWeeks([])).toEqual([]);
  });

  it('names the month and a day', () => {
    expect(monthLabel('2026-12-01')).toBe('Tháng 12, 2026');
    expect(dayLabel(2, 12, 18)).toBe('2 tháng 12: ôn 11–20 thẻ');
    expect(dayLabel(3, 12, 0)).toBe('3 tháng 12: không ôn');
    expect(dayLabel(4, 12, 99)).toBe('4 tháng 12: ôn trên 40 thẻ');
  });
});
