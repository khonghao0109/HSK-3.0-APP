import {
  STUDY_REMINDER_SUBJECT,
  buildStudyReminderText,
  reminderSettingsUrl,
} from './study-reminder.mail';

describe('study reminder mail (M2.B7, Q462)', () => {
  it('[M1] links the plan screen of the goal, without a trailing slash doubling', () => {
    expect(
      reminderSettingsUrl('https://app.example/', {
        learningPurpose: 'hsk_exam',
        targetBand: 3,
      }),
    ).toBe('https://app.example/onboarding/plan?purpose=hsk_exam&band=3');
  });

  it('[M2] links the bare plan path when the goal lacks a purpose or a band', () => {
    expect(
      reminderSettingsUrl('https://app.example', {
        learningPurpose: null,
        targetBand: 3,
      }),
    ).toBe('https://app.example/onboarding/plan');
    expect(
      reminderSettingsUrl('https://app.example', {
        learningPurpose: 'travel',
        targetBand: null,
      }),
    ).toBe('https://app.example/onboarding/plan');
  });

  it('[M3] states the time, the learn link and how to turn reminders off', () => {
    const text = buildStudyReminderText({
      reminderTime: '19:00',
      learnUrl: 'https://app.example/learn',
      settingsUrl:
        'https://app.example/onboarding/plan?purpose=hsk_exam&band=1',
    });
    expect(STUDY_REMINDER_SUBJECT).toBe('Đến giờ học tiếng Trung rồi');
    expect(text).toBe(
      'Xin chào,\n\n' +
        'Đã đến giờ học bạn đặt hôm nay (19:00). Dành vài phút học một bài hoặc ôn từ để giữ thói quen học mỗi ngày nhé.\n\n' +
        'Học tiếp: https://app.example/learn\n\n' +
        'Bạn nhận email này vì đã bật nhắc nhở học tập. Tắt nhắc nhở (cần đăng nhập): https://app.example/onboarding/plan?purpose=hsk_exam&band=1\n',
    );
  });
});
