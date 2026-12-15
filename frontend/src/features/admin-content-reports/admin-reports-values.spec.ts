import { describe, expect, it } from 'vitest';

import {
  contentHref,
  deadlineLabel,
  parseReportsQuery,
  parseTransition,
  serializeReportsQuery,
} from './admin-reports-values';

describe('parseReportsQuery', () => {
  it('keeps known values and the round trip', () => {
    const query = parseReportsQuery({
      page: '3',
      status: 'in_progress',
      category: 'copyright',
      overdue: 'true',
    });
    expect(serializeReportsQuery(query).toString()).toBe(
      'page=3&status=in_progress&category=copyright&overdue=true',
    );
  });

  it('drops anything else', () => {
    const query = parseReportsQuery({
      page: '0',
      status: 'x',
      category: ['copyright'],
      overdue: '1',
    });
    expect(serializeReportsQuery(query).toString()).toBe('page=1');
  });
});

describe('parseTransition', () => {
  it.each([
    [{ status: 'in_progress' }, { status: 'in_progress' }],
    [
      { status: 'resolved', outcome: 'duplicate', extra: 1 },
      { status: 'resolved', outcome: 'duplicate' },
    ],
    [
      { status: 'rejected', outcome: 'not_an_error', reply: ' Đúng. ' },
      { status: 'rejected', outcome: 'not_an_error', reply: 'Đúng.' },
    ],
  ])('%j', (body, expected) => {
    expect(parseTransition(body)).toEqual(expected);
  });

  it.each([
    [null],
    [{ status: 'new' }],
    [{ status: 'in_progress', reply: 'x' }],
    [{ status: 'resolved' }],
    [{ status: 'resolved', outcome: 'not_an_error' }],
    [{ status: 'rejected', outcome: 'not_an_error' }],
    [{ status: 'rejected', outcome: 'not_an_error', reply: '  ' }],
    [{ status: 'resolved', outcome: 'fixed', reply: 'x'.repeat(1001) }],
  ])('refuses %j', (body) => {
    expect(parseTransition(body)).toBeNull();
  });
});

it('a deadline is shown as its last day in Viet Nam', () => {
  // 00:00 on 30/12 in Viet Nam.
  expect(deadlineLabel('2026-12-29T17:00:00.000Z')).toBe('Hết 29/12/2026');
  expect(deadlineLabel(null)).toBe('—');
});

it('contentHref opens the CMS page of each content', () => {
  expect(
    (['word', 'lesson', 'question', 'video'] as const).map((type) =>
      contentHref(type, 7),
    ),
  ).toEqual([
    '/admin/words/7',
    '/admin/content/lessons/7',
    '/admin/questions/7',
    '/admin/videos/7',
  ]);
});
