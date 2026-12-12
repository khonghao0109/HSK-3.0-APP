/**
 * M7.3 (Q484, Q487): when the phone reminds, and in which words. The backend skips the reminder
 * email for APP_REMINDER_DAYS = 8 days after a sync (study-reminder.reader.ts), so the last reminder
 * here must come later than that, or a day passes with neither. 9 covers it at any time of the sync;
 * the day both may remind is accepted.
 */
export const REMINDER_DAYS = 9;
export const REMINDER_TITLE = 'Đến giờ học rồi';
export const reminderBody = (dailyMinutes: number) => `Dành ${dailyMinutes} phút học tiếng Trung hôm nay nhé.`;

/** The next REMINDER_DAYS reminders at `time` (HH:mm) on the phone's clock; today only if still ahead and not studied. */
export function reminderTimes(now: Date, time: string, studiedToday: boolean): Date[] {
  const [hour, minute] = time.split(':').map(Number);
  const times: Date[] = [];
  for (let day = 0; times.length < REMINDER_DAYS; day += 1) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, hour, minute);
    if (day === 0 && (studiedToday || at <= now)) continue;
    times.push(at);
  }
  return times;
}

/** The times offered for the reminder (onboarding plan and Hồ sơ). */
export const REMINDER_TIMES = ['06:30', '07:00', '12:00', '18:00', '19:00', '20:00', '21:00', '22:00'];

// Q487 (PO 11/12/2026), word for word.
export const REMINDER_WHY = (time: string) =>
  `Hán Lộ cần quyền thông báo để nhắc bạn học lúc ${time} mỗi ngày. Bạn có thể tắt bất cứ lúc nào ở Hồ sơ.`;
export const REMINDER_DENIED = 'Thông báo đang bị tắt trong cài đặt của máy.';
export const REMINDER_COPY = {
  name: 'Nhắc học',
  hint: 'Nhắc bạn học đúng giờ đã chọn',
  row: 'Tùy chọn thông báo',
  rowHint: 'Chọn loại thông báo',
  openSettings: 'Mở cài đặt',
  // The Plan screen's line (Q491).
  plan: (time: string) => `Chúng tôi sẽ nhắc bạn qua thông báo trên máy này lúc ${time}.`,
};
