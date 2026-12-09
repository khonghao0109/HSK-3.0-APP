import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProfileAi } from './profile-ai';

const replace = vi.fn();
const refresh = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, refresh }),
}));
const goToConsent = vi.fn();
vi.mock('@/lib/api/learner-session-failure', async (original) => ({
  ...(await original<object>()),
  goToConsent: () => goToConsent(),
}));

const fetchMock = vi.fn<typeof fetch>();
const ok = (data: unknown) => Response.json({ success: true, data });
const fail = (status: number, headers?: HeadersInit) =>
  Response.json({ success: false, error: { kind: 'x' } }, { status, headers });
const toggle = () =>
  act(async () =>
    fireEvent.click(screen.getByRole('switch', { name: 'Giảng viên AI' })),
  );
const click = (name: string | RegExp) =>
  act(async () => fireEvent.click(screen.getByRole('button', { name })));
const CLEAR = /^Xoá lịch sử chat AI/;

beforeEach(() => {
  fetchMock.mockReset();
  replace.mockReset();
  refresh.mockReset();
  goToConsent.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  for (const name of ['showModal', 'close'] as const)
    Object.defineProperty(HTMLDialogElement.prototype, name, {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = name === 'showModal';
      },
    });
});

describe('ProfileAi tutor switch (mobile PROFILE_AI)', () => {
  it.each([true, false])('starts at the saved value %s', (saved) => {
    render(<ProfileAi tutorEnabled={saved} />);
    const box = screen.getByRole('switch', { name: 'Giảng viên AI' });
    expect(box).toHaveProperty('checked', saved);
    expect(box).toHaveAccessibleDescription(
      'Cho phép trợ lý dùng số liệu học đã khử định danh của bạn để nhận xét tiến độ. Tắt bất cứ lúc nào.',
    );
  });

  it('saves the new value with PUT and keeps what the server answers', async () => {
    fetchMock.mockResolvedValueOnce(ok({ tutorEnabled: false }));
    render(<ProfileAi tutorEnabled />);
    await toggle();
    expect(fetchMock).toHaveBeenCalledWith('/api/learner/ai/settings', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tutorEnabled: false }),
      cache: 'no-store',
    });
    expect(screen.getByRole('switch')).toHaveProperty('checked', false);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each<[string, () => Promise<Response>, string]>([
    [
      'a 503',
      async () => fail(503),
      'Chưa lưu được lựa chọn. Thử lại sau ít phút.',
    ],
    [
      'a 429',
      async () => fail(429),
      'Bạn đổi lựa chọn quá nhanh. Thử lại sau một phút.',
    ],
    [
      'a network failure',
      () => Promise.reject(new TypeError('x')),
      'Không kết nối được. Kiểm tra mạng rồi thử lại.',
    ],
  ])(
    'goes back to the old value after %s and says so',
    async (_n, answer, text) => {
      fetchMock.mockImplementationOnce(answer);
      render(<ProfileAi tutorEnabled={false} />);
      await toggle();
      expect(screen.getByRole('switch')).toHaveProperty('checked', false);
      expect(screen.getByRole('alert')).toHaveTextContent(text);
      expect(refresh).not.toHaveBeenCalled();
    },
  );

  it.each<[string, Response, () => void]>([
    [
      '401 to sign-in',
      fail(401),
      () => expect(replace).toHaveBeenCalledWith('/sign-in'),
    ],
    [
      'consent 403 to consent',
      fail(403, { 'x-hsk-consent': 'required' }),
      () => expect(goToConsent).toHaveBeenCalledOnce(),
    ],
    [
      '404 to a refresh that hides the section',
      fail(404),
      () => expect(refresh).toHaveBeenCalledOnce(),
    ],
  ])('sends a %s', async (_n, answer, check) => {
    fetchMock.mockResolvedValueOnce(answer);
    render(<ProfileAi tutorEnabled />);
    await toggle();
    check();
  });
});

describe('ProfileAi clear history', () => {
  it('asks first and sends nothing on Huỷ', async () => {
    render(<ProfileAi tutorEnabled />);
    await click(CLEAR);
    expect(
      screen.getByRole('dialog', { name: 'Xoá lịch sử chat AI?' }),
    ).toHaveAccessibleDescription(
      'Mọi cuộc trò chuyện với trợ lý sẽ bị xoá vĩnh viễn. Không thể khôi phục.',
    );
    await click('Huỷ');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each<[string, () => Promise<Response>, string]>([
    ['deleted', async () => ok(null), 'Đã xoá lịch sử chat AI.'],
    [
      'refused',
      async () => fail(503),
      'Chưa xoá được lịch sử. Thử lại sau ít phút.',
    ],
    [
      'a network failure',
      () => Promise.reject(new TypeError('x')),
      'Chưa xoá được lịch sử. Thử lại sau ít phút.',
    ],
  ])('says so under the row when %s', async (_n, answer, text) => {
    fetchMock.mockImplementationOnce(answer);
    render(<ProfileAi tutorEnabled />);
    await click(CLEAR);
    await click('Xoá lịch sử');
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      '/api/learner/ai/conversations',
      { method: 'DELETE', cache: 'no-store' },
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(text);
    expect(screen.getByRole('button', { name: CLEAR })).toBeVisible();
  });

  it('shows only the clear row without the switch, and drops it once cleared (chat off with history)', async () => {
    fetchMock.mockResolvedValueOnce(ok(null));
    render(<ProfileAi />);
    expect(screen.queryByRole('switch')).toBeNull();
    await click(CLEAR);
    await click('Xoá lịch sử');
    expect(screen.queryByRole('button', { name: CLEAR })).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(/^Đã xoá/);
  });

  it('sends a lost session to sign-in', async () => {
    fetchMock.mockResolvedValueOnce(fail(401));
    render(<ProfileAi tutorEnabled />);
    await click(CLEAR);
    await click('Xoá lịch sử');
    expect(replace).toHaveBeenCalledWith('/sign-in');
  });
});
