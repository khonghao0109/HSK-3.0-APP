import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CourseUnits } from './course-units';
import type { AdminCourse, AdminCourseUnit } from './course-values';

const router = vi.hoisted(() => ({
  refresh: vi.fn(),
  replace: vi.fn(),
  push: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const updatedAt = '2026-12-11T09:00:00.000Z';
const textbook: AdminCourse = {
  id: 5,
  code: 'HSK20_TEXT',
  kind: 'textbook',
  curriculumVersion: 'HSK_2_0',
  title: 'Giáo trình',
  description: null,
  orderIndex: 2,
  status: 'draft',
  keyTextVisible: true,
  deletedAt: null,
  updatedAt,
};
const topic: AdminCourse = { ...textbook, id: 6, kind: 'topic' };
const unit: AdminCourseUnit = {
  id: 7,
  courseId: 6,
  orderIndex: 1,
  gradeNumber: null,
  volume: null,
  title: 'Chào hỏi',
  levelId: 3,
  status: 'draft',
  deletedAt: null,
  updatedAt,
};
const levels = [
  { id: 1, code: 'HSK1' },
  { id: 3, code: 'HSK3' },
];

let fetchMock: ReturnType<typeof vi.fn>;

function json(status: number, body: unknown) {
  return Promise.resolve(Response.json(body, { status }));
}

function lastCall() {
  const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
  return {
    url,
    method: init.method,
    body: init.body ? JSON.parse(String(init.body)) : undefined,
  };
}

function fill(dialog: HTMLElement, label: string, value: string) {
  fireEvent.change(within(dialog).getByLabelText(label), {
    target: { value },
  });
}

beforeEach(() => {
  for (const name of ['showModal', 'close'] as const) {
    Object.defineProperty(HTMLDialogElement.prototype, name, {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.open = name === 'showModal';
      },
    });
  }
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  router.refresh.mockClear();
  router.push.mockClear();
});

afterEach(() => vi.unstubAllGlobals());

describe('CourseUnits (M5.4)', () => {
  it('lists units with level code and a link to their lessons', () => {
    render(<CourseUnits course={topic} units={[unit]} levels={levels} />);
    const table = screen.getByRole('table', { name: /Đơn vị của khoá/u });
    const row = within(table).getAllByRole('row')[1]!;
    expect(row).toHaveTextContent('Chào hỏi');
    expect(row).toHaveTextContent('HSK 3');
    expect(row).toHaveTextContent('Bản nháp');
    expect(
      within(row).getByRole('link', { name: 'Xem bài của đơn vị Chào hỏi' }),
    ).toHaveAttribute('href', '/admin/content?courseUnitId=7');
  });

  it('shows the HSK Level only on a topic course (ADR-009 C4)', () => {
    const { unmount } = render(
      <CourseUnits
        course={textbook}
        units={[{ ...unit, levelId: null }]}
        levels={levels}
      />,
    );
    expect(
      within(
        screen.getByRole('table', { name: /Đơn vị của khoá/u }),
      ).queryByRole('columnheader', { name: 'Cấp HSK' }),
    ).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm đơn vị' }));
    expect(screen.queryByLabelText('Cấp HSK')).toBeNull();
    unmount();
    render(<CourseUnits course={topic} units={[unit]} levels={levels} />);
    expect(
      screen.getByRole('columnheader', { name: 'Cấp HSK' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm đơn vị' }));
    expect(screen.getByLabelText('Cấp HSK')).toBeInTheDocument();
  });

  it('volume without grade is refused on the client', () => {
    render(<CourseUnits course={textbook} units={[]} levels={levels} />);
    fireEvent.click(screen.getByRole('button', { name: 'Thêm đơn vị' }));
    const dialog = screen.getByRole('dialog', { name: 'Thêm đơn vị' });
    fill(dialog, 'Tên đơn vị *', 'Bài 1');
    fill(dialog, 'Thứ tự *', '1');
    fill(dialog, 'Tập', 'upper');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Chọn lớp trước khi chọn tập.',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a topic-course unit needs a Level on the client', () => {
    render(<CourseUnits course={topic} units={[]} levels={levels} />);
    fireEvent.click(screen.getByRole('button', { name: 'Thêm đơn vị' }));
    const dialog = screen.getByRole('dialog', { name: 'Thêm đơn vị' });
    fill(dialog, 'Tên đơn vị *', 'Bài 1');
    fill(dialog, 'Thứ tự *', '1');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Đơn vị của khoá theo chủ đề cần có cấp HSK.',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('POSTs a unit with grade + volume and shows a backend 400 sentence', async () => {
    fetchMock.mockReturnValueOnce(
      json(400, {
        success: false,
        error: { code: 'COURSE_UNIT_VOLUME_REQUIRES_GRADE' },
      }),
    );
    render(<CourseUnits course={textbook} units={[]} levels={levels} />);
    fireEvent.click(screen.getByRole('button', { name: 'Thêm đơn vị' }));
    const dialog = screen.getByRole('dialog', { name: 'Thêm đơn vị' });
    fill(dialog, 'Tên đơn vị *', ' Bài 1 ');
    fill(dialog, 'Thứ tự *', '4');
    fill(dialog, 'Lớp', '3');
    fill(dialog, 'Tập', 'lower');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Chọn lớp trước khi chọn tập.',
    );
    expect(lastCall()).toEqual({
      url: '/api/admin/course-units',
      method: 'POST',
      body: {
        courseId: 5,
        orderIndex: 4,
        title: 'Bài 1',
        gradeNumber: 3,
        volume: 'lower',
        levelId: null,
      },
    });
  });

  it('editing a unit PATCHes with expectedUpdatedAt and maps 409 COURSE_UNIT_HAS_LESSONS', async () => {
    fetchMock.mockReturnValueOnce(
      json(409, {
        success: false,
        error: { code: 'COURSE_UNIT_HAS_LESSONS' },
      }),
    );
    render(<CourseUnits course={topic} units={[unit]} levels={levels} />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Sửa đơn vị Chào hỏi' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Sửa đơn vị' });
    expect(within(dialog).getByLabelText('Cấp HSK')).toHaveValue('3');
    fill(dialog, 'Cấp HSK', '1');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Đơn vị đã có bài học nên không đổi được cấp HSK.',
    );
    expect(lastCall()).toEqual({
      url: '/api/admin/course-units/7',
      method: 'PATCH',
      body: {
        expectedUpdatedAt: updatedAt,
        orderIndex: 1,
        title: 'Chào hỏi',
        gradeNumber: null,
        volume: null,
        levelId: 1,
      },
    });
  });

  it('publishes a unit only after confirmation, and archives it after confirmation', async () => {
    fetchMock.mockReturnValue(
      json(200, { success: true, data: { idempotent: false } }),
    );
    render(<CourseUnits course={topic} units={[unit]} levels={levels} />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Xuất bản đơn vị Chào hỏi' }),
    );
    let dialog = screen.getByRole('dialog', { name: 'Xuất bản đơn vị?' });
    expect(dialog).toHaveTextContent('người học sẽ thấy đơn vị');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Huỷ' }));
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole('button', { name: 'Xuất bản đơn vị Chào hỏi' }),
    );
    dialog = screen.getByRole('dialog', { name: 'Xuất bản đơn vị?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xuất bản' }));
    await waitFor(() =>
      expect(lastCall().url).toBe('/api/admin/course-units/7/publish'),
    );
    // Buttons stay disabled until the publish round trip settles; under load
    // the click below used to land on a disabled button.
    const archive = screen.getByRole('button', {
      name: 'Lưu trữ đơn vị Chào hỏi',
    });
    await waitFor(() => expect(archive).toBeEnabled());
    fireEvent.click(archive);
    dialog = screen.getByRole('dialog', { name: 'Lưu trữ đơn vị?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu trữ' }));
    await waitFor(() =>
      expect(lastCall().url).toBe('/api/admin/course-units/7/archive'),
    );
  });

  it('creates a lesson inside a unit and opens it', async () => {
    fetchMock.mockReturnValueOnce(
      json(200, {
        success: true,
        data: { lesson: { id: 55 }, revision: { id: 1 }, idempotent: false },
      }),
    );
    render(<CourseUnits course={topic} units={[unit]} levels={levels} />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Tạo bài trong đơn vị Chào hỏi' }),
    );
    const dialog = screen.getByRole('dialog', {
      name: 'Tạo bài trong đơn vị Chào hỏi',
    });
    fill(dialog, 'Tiêu đề *', 'Bài 1');
    fill(dialog, 'Thứ tự *', '1');
    fill(dialog, 'Slug *', 'Bai 1');
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Tạo bài học' }),
    );
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Slug chỉ gồm chữ thường, số và dấu gạch ngang.',
    );
    expect(fetchMock).not.toHaveBeenCalled();
    fill(dialog, 'Slug *', 'bai-1');
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Tạo bài học' }),
    );
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith('/admin/content/lessons/55'),
    );
    expect(lastCall()).toEqual({
      url: '/api/admin/course-units/7/lessons',
      method: 'POST',
      body: { title: 'Bài 1', orderIndex: 1, slug: 'bai-1' },
    });
  });

  it('an archived course shows units read-only', () => {
    render(
      <CourseUnits
        course={{ ...topic, status: 'archived', deletedAt: updatedAt }}
        units={[unit]}
        levels={levels}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Thêm đơn vị' })).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Sửa đơn vị Chào hỏi' }),
    ).toBeNull();
  });
});
