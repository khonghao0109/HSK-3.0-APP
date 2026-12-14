import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CourseControls, CourseForm } from './course-form';
import type { AdminCourse } from './course-values';

const router = vi.hoisted(() => ({
  refresh: vi.fn(),
  replace: vi.fn(),
  push: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const updatedAt = '2026-12-11T09:00:00.000Z';
const course: AdminCourse = {
  id: 5,
  code: 'HSK20_TEXT',
  kind: 'textbook',
  curriculumVersion: 'HSK_2_0',
  title: 'Giáo trình HSK 2.0',
  description: 'Mô tả',
  orderIndex: 2,
  status: 'draft',
  keyTextVisible: true,
  deletedAt: null,
  updatedAt,
};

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

describe('CourseForm create (M5.4)', () => {
  it('validates the code pattern on the client before sending', () => {
    render(<CourseForm mode="create" />);
    fireEvent.change(screen.getByLabelText('Mã *'), {
      target: { value: 'bad code' },
    });
    fireEvent.change(screen.getByLabelText('Tên khoá *'), {
      target: { value: 'Khoá A' },
    });
    fireEvent.change(screen.getByLabelText('Thứ tự *'), {
      target: { value: '3' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo khoá học' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Mã gồm 3–40 ký tự: chữ in hoa, số hoặc dấu gạch dưới.',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('POSTs the course and opens its detail page', async () => {
    fetchMock.mockReturnValueOnce(
      json(200, { success: true, data: { ...course, id: 42 } }),
    );
    render(<CourseForm mode="create" />);
    fireEvent.change(screen.getByLabelText('Mã *'), {
      target: { value: 'BIZ_101' },
    });
    fireEvent.change(screen.getByLabelText('Loại khoá *'), {
      target: { value: 'specialty' },
    });
    fireEvent.change(screen.getByLabelText('Tên khoá *'), {
      target: { value: ' Thương mại ' },
    });
    fireEvent.change(screen.getByLabelText('Thứ tự *'), {
      target: { value: '9' },
    });
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Hiện bài khoá cho người học' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Tạo khoá học' }));
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith('/admin/courses/42'),
    );
    expect(lastCall()).toEqual({
      url: '/api/admin/courses',
      method: 'POST',
      body: {
        code: 'BIZ_101',
        kind: 'specialty',
        curriculumVersion: null,
        title: 'Thương mại',
        description: null,
        orderIndex: 9,
        keyTextVisible: false,
      },
    });
  });

  it('shows the 409 unique-conflict sentence', async () => {
    fetchMock.mockReturnValueOnce(
      json(409, {
        success: false,
        error: { code: 'CONTENT_UNIQUE_CONFLICT' },
      }),
    );
    render(<CourseForm mode="create" />);
    fireEvent.change(screen.getByLabelText('Mã *'), {
      target: { value: 'BIZ_101' },
    });
    fireEvent.change(screen.getByLabelText('Tên khoá *'), {
      target: { value: 'A' },
    });
    fireEvent.change(screen.getByLabelText('Thứ tự *'), {
      target: { value: '1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo khoá học' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Mã hoặc thứ tự đã được dùng. Chọn giá trị khác.',
    );
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe('CourseForm edit (M5.4)', () => {
  it('shows code/kind read-only and PATCHes with expectedUpdatedAt', async () => {
    fetchMock.mockReturnValueOnce(json(200, { success: true, data: course }));
    render(<CourseForm mode="edit" course={course} />);
    expect(screen.queryByLabelText('Mã *')).toBeNull();
    expect(screen.getByText('HSK20_TEXT')).toBeVisible();
    expect(screen.getByText('Giáo trình')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Tên khoá *'), {
      target: { value: 'Tên mới' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(lastCall()).toEqual({
      url: '/api/admin/courses/5',
      method: 'PATCH',
      body: {
        expectedUpdatedAt: updatedAt,
        title: 'Tên mới',
        description: 'Mô tả',
        orderIndex: 2,
      },
    });
  });

  it('shows the concurrent-update sentence on 409', async () => {
    fetchMock.mockReturnValueOnce(
      json(409, {
        success: false,
        error: { code: 'CONTENT_CONCURRENT_UPDATE' },
      }),
    );
    render(<CourseForm mode="edit" course={course} />);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Có người vừa cập nhật mục này. Tải lại trang rồi thử lại.',
    );
  });
});

describe('CourseControls (M5.4, Q363, ADR-009 §5)', () => {
  it('turning key text off asks first, then PATCHes keyTextVisible with expectedUpdatedAt', async () => {
    fetchMock.mockReturnValueOnce(
      json(200, { success: true, data: { ...course, keyTextVisible: false } }),
    );
    render(<CourseControls course={course} />);
    const toggle = screen.getByRole('switch', {
      name: 'Hiện bài khoá cho người học',
    });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    expect(fetchMock).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', {
      name: 'Ẩn bài khoá của khoá này?',
    });
    expect(dialog).toHaveTextContent(
      'Người học sẽ không thấy bài khoá ở mọi bài của khoá này',
    );
    expect(dialog).toHaveTextContent(
      'cùng bài tập gắn với bài khoá, kể cả audio bài khoá',
    );
    expect(dialog).toHaveTextContent('Bài chỉ có bài khoá sẽ rời lộ trình');
    expect(dialog).toHaveTextContent('tiến độ chỉ tính phần đang hiện');
    expect(dialog).toHaveTextContent('Dữ liệu không bị xoá');
    expect(dialog).toHaveTextContent('ghi vào nhật ký');
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Ẩn bài khoá' }),
    );
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(lastCall()).toEqual({
      url: '/api/admin/courses/5',
      method: 'PATCH',
      body: { expectedUpdatedAt: updatedAt, keyTextVisible: false },
    });
  });

  it('cancel sends nothing; an error keeps the old switch value and shows why', async () => {
    fetchMock.mockReturnValueOnce(
      json(409, {
        success: false,
        error: { code: 'CONTENT_CONCURRENT_UPDATE' },
      }),
    );
    render(<CourseControls course={course} />);
    const toggle = screen.getByRole('switch', {
      name: 'Hiện bài khoá cho người học',
    });
    fireEvent.click(toggle);
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Huỷ' }),
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Ẩn bài khoá',
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Có người vừa cập nhật mục này. Tải lại trang rồi thử lại.',
    );
    expect(toggle).toBeChecked();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('turning key text back on also confirms, with the "show" wording', async () => {
    fetchMock.mockReturnValueOnce(json(200, { success: true, data: course }));
    render(<CourseControls course={{ ...course, keyTextVisible: false }} />);
    fireEvent.click(
      screen.getByRole('switch', { name: 'Hiện bài khoá cho người học' }),
    );
    const dialog = screen.getByRole('dialog', {
      name: 'Hiện lại bài khoá của khoá này?',
    });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Hiện bài khoá' }),
    );
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(lastCall().body).toEqual({
      expectedUpdatedAt: updatedAt,
      keyTextVisible: true,
    });
  });

  it('publishes a draft only after confirmation, and archives after confirmation', async () => {
    fetchMock.mockReturnValue(
      json(200, { success: true, data: { idempotent: false } }),
    );
    render(<CourseControls course={course} />);
    fireEvent.click(screen.getByRole('button', { name: 'Xuất bản khoá học' }));
    let dialog = screen.getByRole('dialog', { name: 'Xuất bản khoá học?' });
    expect(dialog).toHaveTextContent('Người học sẽ thấy khoá này');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Huỷ' }));
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Xuất bản khoá học' }));
    dialog = screen.getByRole('dialog', { name: 'Xuất bản khoá học?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xuất bản' }));
    await waitFor(() =>
      expect(lastCall()).toEqual({
        url: '/api/admin/courses/5/publish',
        method: 'POST',
        body: undefined,
      }),
    );
    // Controls stay disabled until the publish round trip settles.
    const archive = screen.getByRole('button', { name: 'Lưu trữ khoá học' });
    await waitFor(() => expect(archive).toBeEnabled());
    fireEvent.click(archive);
    dialog = screen.getByRole('dialog', { name: 'Lưu trữ khoá học?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu trữ' }));
    await waitFor(() =>
      expect(lastCall().url).toBe('/api/admin/courses/5/archive'),
    );
  });

  it('an archived course has no actions and a disabled switch', () => {
    render(
      <CourseControls
        course={{ ...course, status: 'archived', deletedAt: updatedAt }}
      />,
    );
    expect(
      screen.queryByRole('button', { name: 'Xuất bản khoá học' }),
    ).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Lưu trữ khoá học' }),
    ).toBeNull();
    expect(
      screen.getByRole('switch', { name: 'Hiện bài khoá cho người học' }),
    ).toBeDisabled();
  });
});
