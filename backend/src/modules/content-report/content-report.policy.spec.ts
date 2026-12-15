import { BadRequestException } from '@nestjs/common';

import {
  appealUntil,
  assertTransition,
  truncateLabel,
} from './content-report.policy';

describe('assertTransition', () => {
  it.each([
    { status: 'in_progress' },
    { status: 'resolved', outcome: 'fixed' },
    { status: 'resolved', outcome: 'removed', reply: 'Đã gỡ.' },
    { status: 'resolved', outcome: 'duplicate' },
    { status: 'rejected', outcome: 'not_an_error', reply: 'Đúng rồi.' },
    { status: 'rejected', outcome: 'cannot_reproduce', reply: 'Không thấy.' },
  ] as const)('accepts %j', (input) => {
    expect(() => assertTransition(input)).not.toThrow();
  });

  it.each([
    ['outcome', { status: 'in_progress', outcome: 'fixed' }],
    ['reply', { status: 'in_progress', reply: 'x' }],
    ['outcome', { status: 'resolved' }],
    ['outcome', { status: 'resolved', outcome: 'not_an_error' }],
    ['outcome', { status: 'rejected', outcome: 'fixed', reply: 'x' }],
    ['reply', { status: 'rejected', outcome: 'not_an_error' }],
  ] as const)('refuses a wrong %s: %j', (field, input) => {
    expect(() => assertTransition(input)).toThrow(BadRequestException);
    try {
      assertTransition(input);
    } catch (error) {
      expect((error as BadRequestException).getResponse()).toMatchObject({
        code: 'CONTENT_REPORT_TRANSITION_INVALID',
        field,
      });
    }
  });
});

it('an appeal is open for 30 days after the report closed', () => {
  expect(appealUntil(new Date('2026-12-01T03:00:00Z'))).toEqual(
    new Date('2026-12-31T03:00:00Z'),
  );
});

it('truncateLabel keeps one line and never splits a character', () => {
  expect(truncateLabel(' 你好\n 吗 ')).toBe('你好 吗');
  const long = truncateLabel('𠮷'.repeat(300));
  expect([...long]).toHaveLength(200);
  expect(long.endsWith('𠮷…')).toBe(true);
});
