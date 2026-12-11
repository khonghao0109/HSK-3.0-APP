/**
 * M2.B7 (Q462): study reminder email. Wording waits for PO review before
 * merge. The "Tắt nhắc nhở" link opens the plan screen, where the reminder
 * switch lives (sign-in required); a one-click link is M5.8.
 */
export const STUDY_REMINDER_SUBJECT = 'Đến giờ học tiếng Trung rồi';

/** Plan screen of this goal; without purpose or band the app sends the learner to the goal step. */
export function reminderSettingsUrl(
  appPublicUrl: string,
  goal: { learningPurpose: string | null; targetBand: number | null },
): string {
  const base = `${appPublicUrl.replace(/\/+$/u, '')}/onboarding/plan`;
  if (goal.learningPurpose === null || goal.targetBand === null) return base;
  const query = new URLSearchParams({
    purpose: goal.learningPurpose,
    band: String(goal.targetBand),
  });
  return `${base}?${query.toString()}`;
}

export function buildStudyReminderText(input: {
  reminderTime: string;
  learnUrl: string;
  settingsUrl: string;
}): string {
  return (
    `Xin chào,\n\n` +
    `Đã đến giờ học bạn đặt hôm nay (${input.reminderTime}). ` +
    `Dành vài phút học một bài hoặc ôn từ để giữ thói quen học mỗi ngày nhé.\n\n` +
    `Học tiếp: ${input.learnUrl}\n\n` +
    `Bạn nhận email này vì đã bật nhắc nhở học tập. ` +
    `Tắt nhắc nhở (cần đăng nhập): ${input.settingsUrl}\n`
  );
}
