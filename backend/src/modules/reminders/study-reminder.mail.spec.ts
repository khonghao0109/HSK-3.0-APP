import {
  STUDY_REMINDER_SUBJECT,
  buildStudyReminderText,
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

  it('[M3] states the time, the learn link and how to turn reminders off', () => {
    const text = buildStudyReminderText({
      reminderTime: '19:00',
      learnUrl: 'https://app.example/learn',
      settingsUrl: 'https://app.example/learn/profile?anchor=nhac-hoc#nhac-hoc',
    });
    expect(STUDY_REMINDER_SUBJECT).toBe('Đến giờ học tiếng Trung rồi');
    expect(text).toBe(
      'Xin chào,\n\n' +
        'Đã đến giờ học bạn đặt hôm nay (19:00). Dành vài phút học một bài hoặc ôn từ để giữ thói quen học mỗi ngày nhé.\n\n' +
        'Học tiếp: https://app.example/learn\n\n' +
        'Bạn nhận email này vì đã bật nhắc nhở học tập. Tắt nhắc nhở (cần đăng nhập): https://app.example/learn/profile?anchor=nhac-hoc#nhac-hoc\n',
    );
  });
});
