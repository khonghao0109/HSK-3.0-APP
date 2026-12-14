/**
 * M2.B7 (Q462): study reminder email. Wording waits for PO review before
 * merge. "Tắt nhắc nhở học" is the one-click link (M5.8, Q480); the settings
 * link opens the "Nhắc học" switch of Hồ sơ (sign-in required, F3).
 */
export const STUDY_REMINDER_SUBJECT = 'Đến giờ học tiếng Trung rồi';

/** F3 (Q468): the "Nhắc học" section of Hồ sơ; the plan screen is no longer touched. */
export function reminderSettingsUrl(appPublicUrl: string): string {
  // R7: `anchor` survives the sign-in redirect, which drops the `#` part.
  return `${appPublicUrl.replace(/\/+$/u, '')}/learn/profile?anchor=nhac-hoc#nhac-hoc`;
}

/** M5.8 (Q480): the token sits in the fragment, so it never reaches a server log. */
export function reminderOptOutUrl(appPublicUrl: string, token: string): string {
  return `${appPublicUrl.replace(/\/+$/u, '')}/reminders/off#token=${token}`;
}

export function buildStudyReminderText(input: {
  reminderTime: string;
  learnUrl: string;
  offUrl: string;
  settingsUrl: string;
}): string {
  return (
    `Xin chào,\n\n` +
    `Đã đến giờ học bạn đặt hôm nay (${input.reminderTime}). ` +
    `Dành vài phút học một bài hoặc ôn từ để giữ thói quen học mỗi ngày nhé.\n\n` +
    `Học tiếp: ${input.learnUrl}\n\n` +
    `Bạn nhận email này vì đã bật nhắc nhở học tập.\n` +
    `Tắt nhắc nhở học: ${input.offUrl}\n` +
    `Đổi giờ nhắc trong Hồ sơ (cần đăng nhập): ${input.settingsUrl}\n`
  );
}
