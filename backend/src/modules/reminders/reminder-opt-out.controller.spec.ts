import {
  REMINDER_OPT_OUT_IP_LIMIT,
  reminderOptOutIpLimit,
} from './reminder-opt-out.controller';

describe('reminderOptOutIpLimit', () => {
  const original = process.env.NODE_ENV;
  afterEach(() => {
    process.env.NODE_ENV = original;
  });

  it('allows 10 posts per IP outside test runs', () => {
    process.env.NODE_ENV = 'production';
    expect(REMINDER_OPT_OUT_IP_LIMIT).toBe(10);
    expect(reminderOptOutIpLimit()).toBe(10);
  });
});
