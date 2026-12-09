import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import type { AiRuntime } from './admin-ai-values';
import { AiKillSwitch } from './ai-kill-switch';

const router = { push: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

// jsdom has no native <dialog>; same minimal polyfill as the users table spec.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});

const on: AiRuntime = {
  enabled: true,
  reason: null,
  blockedUntil: null,
  updatedAt: '2026-12-09T03:00:00.000Z',
};
const off: AiRuntime = {
  enabled: false,
  reason: 'Chi phí tăng',
  blockedUntil: null,
  updatedAt: '2026-12-09T04:30:00.000Z',
};
const PUT_URL = '/api/admin/ai/runtime';

const fetchMock = vi.fn();
function answer(status: number, data?: AiRuntime) {
  return {
    ok: status < 400,
    status,
    json: async () =>
      data ? { success: true, data } : { success: false, error: {} },
  };
}
function sentBody(call = 0): unknown {
  const init = fetchMock.mock.calls[call]?.[1] as { body: string };
  return JSON.parse(init.body);
}
const toggle = () => screen.getByRole('switch', { name: 'Bật trợ lý AI' });
const reasonBox = () => screen.getByRole('textbox', { name: 'Lý do tắt' });
const dialog = () => document.querySelector('dialog') as HTMLDialogElement;

beforeEach(() => {
  router.push.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AiKillSwitch — states read from the server', () => {
  it('on: checked switch, badge "Đang bật", change time, no reason', () => {
    render(<AiKillSwitch initial={on} />);
    expect(screen.getByRole('heading', { name: 'Kill switch' })).toBeVisible();
    expect(toggle()).toBeChecked();
    expect(toggle()).toHaveAccessibleDescription(
      'Khi tắt, người học không còn thấy Trợ lý AI; không mất dữ liệu hội thoại cũ.',
    );
    expect(screen.getByText('Đang bật')).toBeInTheDocument();
    expect(screen.queryByText('Đang tắt')).toBeNull();
    expect(
      screen.getByText('Cập nhật lúc 09/12/2026 10:00'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Lý do:/u)).toBeNull();
    expect(screen.queryByText(/tạm nghỉ/u)).toBeNull();
  });

  it('off: unchecked switch, badge "Đang tắt" and the reason', () => {
    render(<AiKillSwitch initial={off} />);
    expect(toggle()).not.toBeChecked();
    expect(screen.getByText('Đang tắt')).toBeInTheDocument();
    expect(screen.getByText('Lý do: Chi phí tăng')).toBeInTheDocument();
    expect(
      screen.getByText('Cập nhật lúc 09/12/2026 11:30'),
    ).toBeInTheDocument();
  });

  it('never written: no change time line', () => {
    render(<AiKillSwitch initial={{ ...on, updatedAt: null }} />);
    expect(screen.queryByText(/^Cập nhật lúc/u)).toBeNull();
  });

  it('paused: shows the notice with the time while blockedUntil is in the future', () => {
    render(
      <AiKillSwitch
        initial={{ ...on, blockedUntil: '2099-01-01T05:00:00.000Z' }}
      />,
    );
    expect(
      screen.getByText(
        'Trợ lý AI đang tạm nghỉ vì hết hạn mức của nhà cung cấp tới 01/01/2099 12:00. Bật lại không kết thúc được việc tạm nghỉ này.',
      ),
    ).toBeInTheDocument();
  });

  it('a pause that already ended shows no notice', () => {
    render(
      <AiKillSwitch
        initial={{ ...on, blockedUntil: '2020-01-01T05:00:00.000Z' }}
      />,
    );
    expect(screen.queryByText(/tạm nghỉ/u)).toBeNull();
  });
});

describe('AiKillSwitch — turning off goes through the dialog', () => {
  it('opens the dialog by keyboard without calling the server, then sends the reason', async () => {
    fetchMock.mockResolvedValue(answer(200, off));
    const user = userEvent.setup();
    render(<AiKillSwitch initial={on} />);

    await user.tab();
    expect(toggle()).toHaveFocus();
    await user.keyboard(' ');

    expect(dialog()).toHaveAttribute('open');
    expect(
      screen.getByRole('heading', { name: 'Tắt trợ lý AI?' }),
    ).toBeVisible();
    expect(
      screen.getByText(
        'Toàn bộ người học sẽ không còn thấy Trợ lý AI và không gửi được câu hỏi mới. Lịch sử hội thoại cũ vẫn được giữ.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Thao tác này ảnh hưởng mọi người dùng đang hoạt động và được ghi audit log. Chỉ dùng khi pipeline hoặc chi phí có sự cố.',
      ),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(toggle()).toBeChecked();

    const reason = reasonBox();
    expect(reason).toHaveFocus();
    expect(reason).toHaveAttribute('maxlength', '500');
    expect(screen.getByText('0/500')).toBeInTheDocument();
    await user.keyboard('  Chi phí tăng ');
    expect(screen.getByText('15/500')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Tắt trợ lý AI' }));

    await waitFor(() => expect(toggle()).not.toBeChecked());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(PUT_URL);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: 'PUT' });
    expect(sentBody()).toEqual({ enabled: false, reason: 'Chi phí tăng' });
    expect(dialog()).not.toHaveAttribute('open');
    expect(screen.getByRole('status')).toHaveTextContent('Đã tắt trợ lý AI.');
    expect(screen.getByText('Đang tắt')).toBeInTheDocument();
    expect(screen.getByText('Lý do: Chi phí tăng')).toBeInTheDocument();
    expect(toggle()).toHaveFocus();
  });

  it('marks the reason required like "Lý do khoá": an asterisk hidden from screen readers', async () => {
    const user = userEvent.setup();
    render(<AiKillSwitch initial={on} />);
    await user.click(toggle());
    const label = document.querySelector('label[for="aio-reason"]');
    expect(label).toHaveTextContent('Lý do tắt *');
    expect(label?.querySelector('span[aria-hidden="true"]')).toHaveTextContent(
      '*',
    );
    expect(reasonBox()).toHaveAttribute('id', 'aio-reason');
  });

  it('keeps "Tắt trợ lý AI" disabled and sends nothing while the reason is blank', async () => {
    const user = userEvent.setup();
    render(<AiKillSwitch initial={on} />);
    await user.click(toggle());
    const confirm = screen.getByRole('button', { name: 'Tắt trợ lý AI' });
    expect(confirm).toBeDisabled();
    await user.type(reasonBox(), '   ');
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(toggle()).toBeChecked();
    await user.type(reasonBox(), 'Sự cố');
    expect(confirm).toBeEnabled();
  });

  it('"Huỷ" and Esc close the dialog, keep the switch on and return focus', async () => {
    const user = userEvent.setup();
    render(<AiKillSwitch initial={on} />);

    await user.click(toggle());
    await user.click(screen.getByRole('button', { name: 'Huỷ' }));
    expect(dialog()).not.toHaveAttribute('open');
    expect(toggle()).toBeChecked();
    expect(toggle()).toHaveFocus();

    await user.click(toggle());
    expect(dialog()).toHaveAttribute('open');
    fireEvent(dialog(), new Event('cancel', { cancelable: true }));
    expect(dialog()).not.toHaveAttribute('open');
    expect(toggle()).toBeChecked();
    expect(toggle()).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('AiKillSwitch — turning on is one step', () => {
  it('sends enabled true at once and announces it', async () => {
    fetchMock.mockResolvedValue(answer(200, on));
    const user = userEvent.setup();
    render(<AiKillSwitch initial={off} />);
    await user.click(toggle());
    await waitFor(() => expect(toggle()).toBeChecked());
    expect(dialog()).not.toHaveAttribute('open');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sentBody()).toEqual({ enabled: true });
    expect(screen.getByRole('status')).toHaveTextContent('Đã bật trợ lý AI.');
    expect(screen.getByText('Đang bật')).toBeInTheDocument();
  });
});

describe('AiKillSwitch — a failed change never shows a state the server lacks', () => {
  it.each([
    [500, 'Không thực hiện được thao tác. Thử lại sau.'],
    [403, 'Bạn không có quyền thực hiện thao tác này.'],
    [400, 'Yêu cầu không hợp lệ. Kiểm tra lại dữ liệu.'],
    // Only the 400 / 403 / default messages belong here: no "user" wording.
    [404, 'Không thực hiện được thao tác. Thử lại sau.'],
    [409, 'Không thực hiện được thao tác. Thử lại sau.'],
  ])(
    '%i on turning on: error announced, state re-read (still off)',
    async (status, text) => {
      fetchMock
        .mockResolvedValueOnce(answer(status))
        .mockResolvedValueOnce(answer(200, off));
      const user = userEvent.setup();
      render(<AiKillSwitch initial={off} />);
      await user.click(toggle());
      await waitFor(() =>
        expect(screen.getByRole('status')).toHaveTextContent(text),
      );
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock.mock.calls[1]?.[0]).toBe(PUT_URL);
      expect(fetchMock.mock.calls[1]?.[1]?.method ?? 'GET').toBe('GET');
      expect(toggle()).not.toBeChecked();
      expect(screen.getByText('Đang tắt')).toBeInTheDocument();
    },
  );

  it('500 on turning off: dialog closes, switch stays on, the typed reason is kept', async () => {
    fetchMock
      .mockResolvedValueOnce(answer(500))
      .mockResolvedValueOnce(answer(200, on));
    const user = userEvent.setup();
    render(<AiKillSwitch initial={on} />);
    await user.click(toggle());
    await user.type(reasonBox(), 'Sự cố');
    await user.click(screen.getByRole('button', { name: 'Tắt trợ lý AI' }));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Không thực hiện được thao tác. Thử lại sau.',
      ),
    );
    expect(dialog()).not.toHaveAttribute('open');
    expect(toggle()).toBeChecked();
    expect(screen.getByText('Đang bật')).toBeInTheDocument();
    await user.click(toggle());
    expect(reasonBox()).toHaveValue('Sự cố');
  });

  it('network error whose change did reach the server: shows what the server says', async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(answer(200, on));
    const user = userEvent.setup();
    render(<AiKillSwitch initial={off} />);
    await user.click(toggle());
    await waitFor(() => expect(toggle()).toBeChecked());
    expect(screen.getByRole('status')).toHaveTextContent(
      'Không thực hiện được thao tác. Thử lại sau.',
    );
    expect(screen.getByText('Đang bật')).toBeInTheDocument();
  });

  it('change and re-read both fail: no switch, the read error with a retry', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const user = userEvent.setup();
    render(<AiKillSwitch initial={off} />);
    await user.click(toggle());
    await waitFor(() => expect(screen.queryByRole('switch')).toBeNull());
    expect(
      screen.getByText('Không tải được trạng thái trợ lý AI. Thử lại sau.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Đang tắt')).toBeNull();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeEnabled();

    // A retry that works drops the error line of the failed change.
    expect(screen.getByRole('status')).not.toBeEmptyDOMElement();
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(answer(200, off));
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(toggle()).not.toBeChecked());
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('a 200 with a malformed body on the change: error announced, state re-read', async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: { enabled: 'yes' } }),
      })
      .mockResolvedValueOnce(answer(200, off));
    const user = userEvent.setup();
    render(<AiKillSwitch initial={off} />);
    await user.click(toggle());
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Không thực hiện được thao tác. Thử lại sau.',
      ),
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(toggle()).not.toBeChecked();
  });

  it('a second activation while the change is in flight sends one request', async () => {
    let finish: (value: unknown) => void = () => undefined;
    fetchMock.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const user = userEvent.setup();
    render(<AiKillSwitch initial={on} />);
    await user.click(toggle());
    await user.type(reasonBox(), 'Sự cố');
    const confirm = screen.getByRole('button', { name: 'Tắt trợ lý AI' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    fireEvent.click(toggle());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    finish(answer(200, off));
    await waitFor(() => expect(toggle()).not.toBeChecked());
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('off: a second click while the first change is in flight sends one PUT', async () => {
    let finish: (value: unknown) => void = () => undefined;
    fetchMock.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    render(<AiKillSwitch initial={off} />);
    fireEvent.click(toggle());
    fireEvent.click(toggle());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    finish(answer(200, on));
    await waitFor(() => expect(toggle()).toBeChecked());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sentBody()).toEqual({ enabled: true });
  });

  it('401: goes to the login page', async () => {
    fetchMock.mockResolvedValue(answer(401));
    const user = userEvent.setup();
    render(<AiKillSwitch initial={off} />);
    await user.click(toggle());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/login'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(toggle()).not.toBeChecked();
  });
});

describe('AiKillSwitch — failed initial read', () => {
  it('shows the error and no switch or badge; "Thử lại" reads the state', async () => {
    fetchMock.mockResolvedValue(answer(200, off));
    const user = userEvent.setup();
    render(<AiKillSwitch initial={null} />);
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByText('Đang bật')).toBeNull();
    expect(screen.queryByText('Đang tắt')).toBeNull();
    expect(
      screen.getByText('Không tải được trạng thái trợ lý AI. Thử lại sau.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(toggle()).not.toBeChecked());
    expect(fetchMock.mock.calls[0]?.[0]).toBe(PUT_URL);
    expect(screen.getByText('Đang tắt')).toBeInTheDocument();
    expect(
      screen.queryByText('Không tải được trạng thái trợ lý AI. Thử lại sau.'),
    ).toBeNull();
  });

  it('a retry that fails keeps the error and shows no switch', async () => {
    fetchMock.mockResolvedValue(answer(503));
    const user = userEvent.setup();
    render(<AiKillSwitch initial={null} />);
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Thử lại' })).toBeEnabled(),
    );
    expect(screen.queryByRole('switch')).toBeNull();
  });
});
