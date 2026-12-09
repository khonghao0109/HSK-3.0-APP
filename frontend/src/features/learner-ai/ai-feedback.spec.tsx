import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LearnerToastProvider } from '@/features/learner-shell/learner-toast';

import { AiFeedback } from './ai-feedback';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
const goToConsent = vi.fn();
vi.mock('@/lib/api/learner-session-failure', async (original) => ({
  ...(await original<object>()),
  goToConsent: () => goToConsent(),
}));

const fetchMock = vi.fn<typeof fetch>();
const URL = '/api/learner/ai/messages/3/feedback';
const bodies = () =>
  fetchMock.mock.calls.map(([url, init]) => {
    expect(url).toBe(URL);
    expect(init).toMatchObject({ method: 'POST', cache: 'no-store' });
    return JSON.parse(String(init?.body));
  });
const saved = () => Response.json({ success: true, data: { messageId: 3 } });
const pressed = () =>
  screen
    .getAllByRole('button', { pressed: true })
    .map((button) => button.textContent);
const press = (name: string) =>
  act(async () => fireEvent.click(screen.getByRole('button', { name })));
const FAILED = 'Chưa gửi được phản hồi. Thử lại sau ít phút.';

beforeEach(() => {
  fetchMock.mockReset();
  replace.mockReset();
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
const show = (rating: 'unclear' | null = null) =>
  render(<AiFeedback messageId={3} saved={rating} />, {
    wrapper: LearnerToastProvider,
  });

describe('AiFeedback (mobile AnswerExtras, Q406)', () => {
  it.each([
    ['Hữu ích', 'helpful'],
    ['Chưa rõ', 'unclear'],
  ])('sends %s, keeps it pressed and thanks', async (name, rating) => {
    fetchMock.mockResolvedValueOnce(saved());
    show();
    expect(
      screen.getByRole('group', { name: 'Bạn thấy câu trả lời thế nào?' }),
    ).toBeVisible();
    await press(name);
    expect(bodies()).toEqual([{ rating }]);
    expect(pressed()).toEqual([name]);
    expect(
      screen.getByText('Cảm ơn bạn! Phản hồi đã được ghi nhận.'),
    ).toBeVisible();
  });

  it.each([
    ['a network failure', () => Promise.reject(new TypeError('x'))],
    ['a refusal', () => Promise.resolve(Response.json({}, { status: 503 }))],
  ])(
    'goes back to the saved rating after %s and says so',
    async (_name, fail) => {
      fetchMock.mockImplementationOnce(fail);
      show('unclear');
      await press('Hữu ích');
      expect(pressed()).toEqual(['Chưa rõ']);
      expect(screen.getByRole('alert')).toHaveTextContent(FAILED);
    },
  );

  it('sends one rating at a time: another one meanwhile fails, the same one is a double tap', async () => {
    let answer!: (response: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise((done) => void (answer = done)));
    show();
    await press('Hữu ích');
    await press('Hữu ích');
    expect(screen.queryByRole('alert')).toBeNull();
    await press('Chưa rõ');
    expect(screen.getByRole('alert')).toHaveTextContent(FAILED);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => answer(saved()));
    expect(pressed()).toEqual(['Hữu ích']);
  });

  it.each([
    [401, {}, () => expect(replace).toHaveBeenCalledWith('/sign-in')],
    [
      403,
      { 'x-hsk-consent': 'required' },
      () => expect(goToConsent).toHaveBeenCalled(),
    ],
  ])('leaves on %d', async (status, headers, left) => {
    fetchMock.mockResolvedValueOnce(Response.json({}, { status, headers }));
    show();
    await press('Hữu ích');
    left();
    expect(screen.queryAllByRole('button', { pressed: true })).toEqual([]);
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('reports with the chosen reason and the trimmed note, which stays until it is sent', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({}, { status: 503 }))
      .mockResolvedValueOnce(saved());
    show();
    await press('Báo cáo');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(
      screen.getByRole('heading', { name: 'Báo cáo câu trả lời' }),
    ).toBeVisible();
    expect(screen.getByRole('radio', { name: 'Thông tin sai' })).toBeChecked();
    fireEvent.click(
      screen.getByRole('radio', { name: 'Nội dung không phù hợp' }),
    );
    const note = screen.getByRole('textbox', {
      name: 'Mô tả thêm (không bắt buộc)',
    });
    expect(note).toHaveAttribute('maxlength', '500');
    expect(note).toHaveAttribute(
      'placeholder',
      'Ví dụ: ví dụ minh hoạ dùng sai cấu trúc…',
    );
    fireEvent.change(note, { target: { value: '  ví dụ sai  ' } });
    await press('Gửi');
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent(FAILED);
    await press('Báo cáo');
    expect(screen.getByRole('textbox')).toHaveValue('  ví dụ sai  ');
    await press('Gửi');
    const report = {
      rating: 'report',
      reason: 'Nội dung không phù hợp',
      note: 'ví dụ sai',
    };
    expect(bodies()).toEqual([report, report]);
    expect(pressed()).toEqual(['Báo cáo']);
    expect(
      screen.getByText('Đã gửi báo cáo. Cảm ơn bạn đã giúp Hán Lộ tốt hơn.'),
    ).toBeVisible();
    await press('Báo cáo');
    expect(screen.getByRole('textbox')).toHaveValue('');
  });

  it('sends no note when it is blank, and nothing on Huỷ', async () => {
    fetchMock.mockResolvedValueOnce(saved());
    show();
    await press('Báo cáo');
    await press('Huỷ');
    expect(fetchMock).not.toHaveBeenCalled();
    await press('Báo cáo');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '  ' } });
    await press('Gửi');
    expect(bodies()).toEqual([{ rating: 'report', reason: 'Thông tin sai' }]);
  });
});
