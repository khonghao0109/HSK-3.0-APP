// Same wording and formats as the web learner app (frontend/src/features/learner-*).
export const TOAST_COMING_SOON = 'Tính năng sắp ra mắt.';
export const TOAST_NOTIFICATIONS = 'Thông báo sẽ có khi tính năng ra mắt.';
export const TOAST_LOCKED = 'Hoàn thành bài trước để mở khoá.';

const VI_WEEKDAYS = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
// Asia/Ho_Chi_Minh is UTC+7 all year (no DST since 1975).
const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Calendar date in Vietnam time. Plain arithmetic, not Intl: Hermes ships without
 * full locale data and its formatToParts gave "Thứ, /03/12" on device (K4).
 */
export function vietnamDate(now: Date) {
  const vn = new Date(now.getTime() + VIETNAM_OFFSET_MS);
  const pad = (value: number) => String(value).padStart(2, '0');
  return {
    weekday: VI_WEEKDAYS[vn.getUTCDay()],
    day: pad(vn.getUTCDate()),
    month: pad(vn.getUTCMonth() + 1),
    year: String(vn.getUTCFullYear()),
  };
}

/** "Thứ Ba, 17/11/2026" in Vietnam time. */
export function homeDateLabel(now: Date): string {
  const { weekday, day, month, year } = vietnamDate(now);
  return `${weekday}, ${day}/${month}/${year}`;
}

/** `HSK1` → `HSK 1`; `HSK7_9` → `HSK 7–9`. Unknown codes pass through. */
export function levelLabel(code: string): string {
  const range = /^HSK(\d+)_(\d+)$/u.exec(code);
  if (range) return `HSK ${range[1]}–${range[2]}`;
  const single = /^HSK(\d+)$/u.exec(code);
  return single ? `HSK ${single[1]}` : code;
}

export const percentOf = (done: number, total: number) => (total > 0 ? Math.round((done / total) * 100) : 0);

/** `m:ss` of a clip, whole seconds rounded down (web formatClock, Q55). */
export function formatClock(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
