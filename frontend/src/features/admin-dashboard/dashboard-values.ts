/** M5.5 — hằng số và câu chữ thuần (không Zod) của trang Tổng quan. */
export const SCORE_BUCKETS = [
  '90-100',
  '80-89',
  '70-79',
  '60-69',
  '0-59',
] as const;
export const SKILLS = ['listening', 'reading', 'writing', 'speaking'] as const;
export const ACTIVITY_ACTIONS = [
  'lesson_completed',
  'exam_submitted',
  'login',
] as const;

export const SCORE_BUCKET_LABEL: Record<
  (typeof SCORE_BUCKETS)[number],
  string
> = {
  '90-100': '90 – 100',
  '80-89': '80 – 89',
  '70-79': '70 – 79',
  '60-69': '60 – 69',
  '0-59': '< 60',
};
export const SKILL_LABEL: Record<(typeof SKILLS)[number], string> = {
  listening: 'Nghe',
  reading: 'Đọc',
  writing: 'Viết',
  speaking: 'Nói',
};
export const ACTIVITY_LABEL: Record<(typeof ACTIVITY_ACTIONS)[number], string> =
  {
    lesson_completed: 'Hoàn thành bài học',
    exam_submitted: 'Nộp bài kiểm tra',
    login: 'Đăng nhập',
  };

const integer = new Intl.NumberFormat('vi-VN');
const oneDecimal = new Intl.NumberFormat('vi-VN', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** 12458 → "12.458". */
export const formatCount = (value: number) => integer.format(value);
/** 78.4 → "78,4". */
export const formatDecimal = (value: number) => oneDecimal.format(value);
/** 0.686 → "68,6%"; chưa có mẫu → "—". */
export const formatRate = (value: number | null) =>
  value === null ? '—' : `${oneDecimal.format(value * 100)}%`;
/** 2026-12-14 → 14/12/2026. */
export const formatDay = (day: string) => day.split('-').reverse().join('/');

const vietnamDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
/** Hôm nay ở Việt Nam, dạng `YYYY-MM-DD` của ô ngày. */
export const vietnamToday = () => vietnamDay.format(new Date());

export type Trend = { direction: 'up' | 'down' | 'flat'; text: string } | null;

function trend(delta: number, text: string): Trend {
  if (delta === 0) return { direction: 'flat', text: 'Không đổi' };
  return delta > 0
    ? { direction: 'up', text: `↑ ${text}` }
    : { direction: 'down', text: `↓ ${text}` };
}

/** Số đếm: thay đổi tương đối. Kỳ trước bằng 0 thì không có phần trăm. */
export function countTrend(current: number, previous: number): Trend {
  if (previous === 0) return current === 0 ? trend(0, '') : null;
  const percent = ((current - previous) / previous) * 100;
  return trend(current - previous, `${formatDecimal(Math.abs(percent))}%`);
}

/** Tỷ lệ và điểm: chênh lệch tuyệt đối, theo `unit`. */
export function pointTrend(
  current: number | null,
  previous: number | null,
  unit: string,
): Trend {
  if (current === null || previous === null) return null;
  // Làm tròn như số hiển thị: 78,44 và 78,41 là "Không đổi".
  const delta = Math.round((current - previous) * 10) / 10;
  return trend(delta, `${formatDecimal(Math.abs(delta))} ${unit}`);
}

/**
 * Phần trăm thật (chú giải), cùng phần và điểm bắt đầu (0–100) để vẽ. Lát có
 * bài luôn chiếm ít nhất 1% vòng để còn thấy; lát lớn nhất nhường phần đó.
 */
export function scoreSlices<T extends { count: number }>(
  rows: readonly T[],
): Array<T & { percent: number; share: number; start: number }> {
  const sum = (values: number[]) => values.reduce((all, one) => all + one, 0);
  const total = sum(rows.map((row) => row.count));
  const percents = rows.map(({ count }) =>
    total === 0 ? 0 : (count / total) * 100,
  );
  const shares = percents.map((percent) =>
    percent === 0 ? 0 : Math.max(percent, 1),
  );
  const excess = sum(shares) - sum(percents);
  const largest = shares.indexOf(Math.max(...shares));
  return rows.map((row, index) => ({
    ...row,
    percent: percents[index] ?? 0,
    share: (shares[index] ?? 0) - (index === largest ? excess : 0),
    start: sum(shares.slice(0, index)) - (index > largest ? excess : 0),
  }));
}
