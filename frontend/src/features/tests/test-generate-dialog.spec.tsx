import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TestGenerateButton } from './test-generate-dialog';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

let fetchMock: ReturnType<typeof vi.fn>;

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
  router.push.mockClear();
  router.replace.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function failure(status: number, code?: string, details?: unknown) {
  return Response.json(
    { success: false, error: { kind: 'x', message: 'x', code, details } },
    { status },
  );
}

function openDialog() {
  render(<TestGenerateButton />);
  fireEvent.click(screen.getByRole('button', { name: 'Sinh đề' }));
  return screen.getByRole('dialog', { name: 'Sinh đề từ cấu trúc chuẩn' });
}

describe('TestGenerateButton (Q357)', () => {
  it('sends the chosen blueprint, draft flag and title, then opens the new test', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ success: true, data: { id: 42 } }, { status: 201 }),
    );
    openDialog();
    fireEvent.change(screen.getByLabelText('Cấu trúc đề'), {
      target: { value: 'hsk1-reading' },
    });
    fireEvent.click(screen.getByLabelText(/Dùng cả câu nháp/));
    fireEvent.change(screen.getByLabelText('Tên đề (không bắt buộc)'), {
      target: { value: '  Đề luyện Đọc  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sinh đề nháp' }));
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith('/admin/tests/42'),
    );
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/admin/tests/generate');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({
      blueprintCode: 'hsk1-reading',
      includeDraft: true,
      title: 'Đề luyện Đọc',
    });
  });

  it('omits an empty title and defaults to the standard blueprint', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ success: true, data: { id: 7 } }, { status: 201 }),
    );
    openDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Sinh đề nháp' }));
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      blueprintCode: 'hsk1-standard',
      includeDraft: false,
    });
  });

  it('explains a pool shortage with the part and counts', async () => {
    fetchMock.mockResolvedValueOnce(
      failure(422, 'BLUEPRINT_POOL_INSUFFICIENT', {
        part: 'r1',
        needed: 5,
        available: 2,
        fromSet: false,
      }),
    );
    openDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Sinh đề nháp' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ngân hàng chưa đủ câu cho phần r1: cần 5, hiện có 2.',
    );
    expect(router.push).not.toHaveBeenCalled();
  });

  it('falls back to a plain shortage sentence when the counts were dropped', async () => {
    fetchMock.mockResolvedValueOnce(
      failure(422, 'BLUEPRINT_POOL_INSUFFICIENT'),
    );
    openDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Sinh đề nháp' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Ngân hàng chưa đủ câu để sinh đề này.');
    expect(alert).not.toHaveTextContent('undefined');
  });

  it('maps not found, archived and session errors', async () => {
    fetchMock.mockResolvedValueOnce(failure(404, 'BLUEPRINT_NOT_FOUND'));
    openDialog();
    const submit = screen.getByRole('button', { name: 'Sinh đề nháp' });
    fireEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không tìm thấy cấu trúc đề này.',
    );

    fetchMock.mockResolvedValueOnce(failure(409, 'BLUEPRINT_ARCHIVED'));
    fireEvent.click(submit);
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Cấu trúc đề đã lưu trữ, không sinh đề được.',
      ),
    );

    fetchMock.mockResolvedValueOnce(failure(401));
    fireEvent.click(submit);
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/login?reason=session'),
    );
  });
});
