import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { push, replace } = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace }) }));

import { VideoCreateForm } from './video-metadata-form';

const levels = [{ id: 3, code: 'HSK3' }];
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
const json = (data: unknown) =>
  new Response(JSON.stringify({ success: true, data }), { status: 200 });
const body = (call: number) =>
  JSON.parse(String((fetchMock.mock.calls[call]?.[1] as RequestInit).body));

describe('VideoCreateForm', () => {
  it('checks the URL first, then creates and opens the editor', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(json({ videoId: 41, idempotent: false }));
    render(<VideoCreateForm levels={levels} />);
    await user.type(
      screen.getByLabelText(/URL YouTube/u),
      'https://vimeo.com/1',
    );
    await user.click(screen.getByRole('button', { name: 'Tạo video' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Nhập URL YouTube dạng watch?v=… hoặc youtu.be/….',
    );
    expect(screen.getByLabelText(/URL YouTube/u)).toHaveFocus();
    await user.clear(screen.getByLabelText(/URL YouTube/u));
    await user.type(
      screen.getByLabelText(/URL YouTube/u),
      'https://youtu.be/dQw4w9WgXcQ',
    );
    await user.type(screen.getByLabelText(/Tiêu đề/u), 'Đặt phòng');
    await user.selectOptions(screen.getByLabelText(/Cấp HSK/u), '3');
    await user.click(screen.getByRole('button', { name: 'Tạo video' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/admin/videos/41'));
    expect(body(0)).toMatchObject({
      title: 'Đặt phòng',
      levelId: 3,
      orderIndex: 1,
    });
  });
});
