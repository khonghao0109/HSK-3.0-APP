import {
  STUDY_REMINDER_SUBJECT,
  buildStudyReminderText,
  reminderOptOutUrl,
  reminderSettingsUrl,
} from './study-reminder.mail';

describe('study reminder mail (M2.B7, Q462)', () => {
  it('[M1] links the "Nhắc học" section of Hồ sơ, without a trailing slash doubling (F3, Q468)', () => {
    expect(reminderSettingsUrl('https://app.example/')).toBe(
      'https://app.example/learn/profile?anchor=nhac-hoc#nhac-hoc',
    );
    expect(reminderSettingsUrl('https://app.example')).toBe(
      'https://app.example/learn/profile?anchor=nhac-hoc#nhac-hoc',
    );
  });

  it('[M2] puts the one-click token in the fragment of /reminders/off (M5.8, Q480)', () => {
    const token = 'A'.repeat(40) + '_-9';
    expect(reminderOptOutUrl('https://app.example/', token)).toBe(
      `https://app.example/reminders/off#token=${token}`,
    );
  });

  it('[M3] states the time, the learn link, the one-click opt-out and the settings link', () => {
    const text = buildStudyReminderText({
      reminderTime: '19:00',
      learnUrl: 'https://app.example/learn',
      offUrl: 'https://app.example/reminders/off#token=T',
      settingsUrl: 'https://app.example/learn/profile?anchor=nhac-hoc#nhac-hoc',
    });
    expect(STUDY_REMINDER_SUBJECT).toBe('Đến giờ học tiếng Trung rồi');
    expect(text).toBe(
      'Xin chào,\n\n' +
        'Đã đến giờ học bạn đặt hôm nay (19:00). Dành vài phút học một bài hoặc ôn từ để giữ thói quen học mỗi ngày nhé.\n\n' +
        'Học tiếp: https://app.example/learn\n\n' +
        'Bạn nhận email này vì đã bật nhắc nhở học tập.\n' +
        'Tắt nhắc nhở học: https://app.example/reminders/off#token=T\n' +
        'Đổi giờ nhắc trong Hồ sơ (cần đăng nhập): https://app.example/learn/profile?anchor=nhac-hoc#nhac-hoc\n',
    );
  });
});
