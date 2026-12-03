// Same wording and formats as the web learner app (frontend/src/features/learner-*).
export const TOAST_COMING_SOON = 'Tính năng sắp ra mắt.';
export const TOAST_NOTIFICATIONS = 'Thông báo sẽ có khi tính năng ra mắt.';
export const TOAST_LOCKED = 'Hoàn thành bài trước để mở khoá.';

/** "Thứ Ba, 17/11/2026" in Vietnam time. */
export function homeDateLabel(now: Date, timeZone = 'Asia/Ho_Chi_Minh'): string {
  const parts = new Intl.DateTimeFormat('vi-VN', {
    timeZone,
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  const weekday = part('weekday');
  return `${weekday.charAt(0).toLocaleUpperCase('vi-VN')}${weekday.slice(1)}, ${part('day')}/${part('month')}/${part('year')}`;
}

/** `HSK1` → `HSK 1`; `HSK7_9` → `HSK 7–9`. Unknown codes pass through. */
export function levelLabel(code: string): string {
  const range = /^HSK(\d+)_(\d+)$/u.exec(code);
  if (range) return `HSK ${range[1]}–${range[2]}`;
  const single = /^HSK(\d+)$/u.exec(code);
  return single ? `HSK ${single[1]}` : code;
}

export const percentOf = (done: number, total: number) => (total > 0 ? Math.round((done / total) * 100) : 0);
