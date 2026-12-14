import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  coursePageHref,
  parseCourseQuery,
  serializeCourseQuery,
} from './course-query';
import { CourseFilters, CourseTable } from './course-table';
import type { AdminCourse } from './course-values';

function course(overrides: Partial<AdminCourse> = {}): AdminCourse {
  return {
    id: 5,
    code: 'HSK30_TOPIC',
    kind: 'topic',
    curriculumVersion: 'HSK_3_0',
    title: 'HSK 3.0 theo chủ đề',
    description: null,
    orderIndex: 1,
    status: 'published',
    keyTextVisible: true,
    deletedAt: null,
    updatedAt: '2026-12-11T02:05:00.000Z',
    ...overrides,
  };
}

describe('course list query (M5.4)', () => {
  it('keeps valid filters and drops broken ones', () => {
    expect(
      parseCourseQuery({
        page: '2',
        limit: '50',
        kind: 'textbook',
        status: 'draft',
        curriculumVersion: 'HSK_2_0',
        x: 'y',
      }),
    ).toEqual({
      page: 2,
      limit: 50,
      kind: 'textbook',
      status: 'draft',
      curriculumVersion: 'HSK_2_0',
    });
    expect(
      parseCourseQuery({
        page: 'abc',
        limit: '999',
        kind: 'other',
        status: 'gone',
        curriculumVersion: 'HSK_9',
      }),
    ).toEqual({ page: 1, limit: 20 });
    const query = parseCourseQuery({ kind: 'topic' });
    expect(serializeCourseQuery(query).toString()).toBe(
      'page=1&limit=20&kind=topic',
    );
    expect(coursePageHref(query, 3)).toBe(
      '/admin/courses?page=3&limit=20&kind=topic',
    );
  });
});

describe('CourseTable (M5.4)', () => {
  it('shows code, title, Vietnamese kind/curriculum labels, key text and Q95 date', () => {
    render(
      <CourseTable
        courses={[
          course(),
          course({
            id: 6,
            code: 'BIZ_101',
            kind: 'specialty',
            curriculumVersion: null,
            title: 'Thương mại',
            status: 'draft',
            keyTextVisible: false,
            orderIndex: 9,
          }),
        ]}
      />,
    );
    const table = screen.getByRole('table', { name: /Danh sách khoá học/u });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(rows[1]).toHaveTextContent('HSK30_TOPIC');
    expect(rows[1]).toHaveTextContent('Theo chủ đề');
    expect(rows[1]).toHaveTextContent('HSK 3.0');
    expect(rows[1]).toHaveTextContent('Hiện');
    expect(rows[1]).toHaveTextContent('Đã xuất bản');
    expect(rows[1]).toHaveTextContent('11/12/2026 09:05');
    expect(rows[2]).toHaveTextContent('Chuyên ngành');
    expect(rows[2]).toHaveTextContent('Ẩn');
    expect(rows[2]).toHaveTextContent('—');
    expect(
      within(table).getByRole('link', { name: 'Sửa khoá BIZ_101' }),
    ).toHaveAttribute('href', '/admin/courses/6');
    // Thẻ cho màn hẹp dùng cùng dữ liệu.
    expect(
      screen.getByRole('list', { name: 'Danh sách khoá học cho màn hẹp' }),
    ).toBeInTheDocument();
  });

  it('shows an empty state with a reset link', () => {
    render(<CourseTable courses={[]} />);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Không có khoá học nào khớp bộ lọc.',
    );
    expect(screen.getByRole('link', { name: 'Xoá lọc' })).toHaveAttribute(
      'href',
      '/admin/courses',
    );
  });
});

describe('CourseFilters (M5.4)', () => {
  it('renders kind/status/curriculum selects with the current values', () => {
    render(
      <CourseFilters
        query={{ page: 1, limit: 20, kind: 'specialty', status: 'draft' }}
      />,
    );
    const form = screen.getByRole('search', { name: 'Lọc khoá học' });
    expect(within(form).getByLabelText('Loại khoá')).toHaveValue('specialty');
    expect(within(form).getByLabelText('Trạng thái')).toHaveValue('draft');
    expect(within(form).getByLabelText('Chương trình')).toHaveValue('');
    expect(
      within(form).getByRole('option', { name: 'Giáo trình' }),
    ).toHaveValue('textbook');
    expect(within(form).getByRole('option', { name: 'HSK 2.0' })).toHaveValue(
      'HSK_2_0',
    );
    expect(within(form).getByRole('link', { name: 'Xoá lọc' })).toHaveAttribute(
      'href',
      '/admin/courses',
    );
  });
});
