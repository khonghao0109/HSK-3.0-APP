import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { AdminUsersTable } from './admin-users-table';
import type { AdminUserRow } from './admin-users-values';

const router = { refresh: vi.fn(), push: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

// jsdom chưa cài đặt <dialog> native; polyfill tối thiểu để kiểm logic
// showModal/close + sự kiện close (TL-72) mà không mock component.
beforeAll(() => {
  if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '');
    };
  }
  if (typeof HTMLDialogElement.prototype.close !== 'function') {
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  }
});

const activeUser: AdminUserRow = {
  id: 21,
  email: 'm53-active@example.test',
  name: 'M53 Active Target',
  role: 'user',
  status: 'active',
  lastLoginAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};
const suspendedUser: AdminUserRow = {
  id: 22,
  email: 'm53-suspended@example.test',
  name: 'M53 Suspended Target',
  role: 'user',
  status: 'suspended',
  lastLoginAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};
const pendingUser: AdminUserRow = {
  id: 23,
  email: 'm53-pending@example.test',
  name: 'M53 Pending Target',
  role: 'user',
  status: 'deletion_pending',
  lastLoginAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};
const selfUser: AdminUserRow = {
  id: 99,
  email: 'admin.frontend@example.test',
  name: 'Lin Qiao',
  role: 'admin',
  status: 'active',
  lastLoginAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

const users = [activeUser, suspendedUser, pendingUser, selfUser];

function desktopTable() {
  return screen.getByRole('table');
}

function renderTable() {
  render(<AdminUsersTable users={users} currentUserId={selfUser.id} />);
}

function deletionButton(row: HTMLElement, label: string) {
  return within(row).getByRole('button', { name: `Xoá tài khoản ${label}` });
}

function rowFor(name: string) {
  return within(desktopTable()).getByRole('row', {
    name: new RegExp(name, 'u'),
  });
}

function dialogElement(): HTMLDialogElement {
  const element = document.querySelector('dialog');
  if (!(element instanceof HTMLDialogElement)) {
    throw new Error('dialog not found');
  }
  return element;
}

const fetchMock = vi.fn();

beforeEach(() => {
  router.refresh.mockReset();
  router.push.mockReset();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({
    ok: true,
    status: 201,
    json: async () => ({
      success: true,
      data: {
        requestId: 77,
        scheduledAt: '2026-11-09T10:00:00.000Z',
        initiatedBy: 'admin',
      },
    }),
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AdminUsersTable — under-age deletion action (M1.7d)', () => {
  it('renders an enabled delete action for active, suspended and deletion_pending rows', () => {
    renderTable();

    for (const user of [activeUser, suspendedUser, pendingUser]) {
      const label = user.name ?? user.email;
      expect(deletionButton(rowFor(label), label)).toBeEnabled();
    }
    expect(
      within(desktopTable()).getByRole('button', {
        name: `Xoá tài khoản ${selfUser.name}`,
      }),
    ).toBeDisabled();
  });

  it('disables the delete action on your own row and explains it with aria-describedby', () => {
    renderTable();

    const button = within(desktopTable()).getByRole('button', {
      name: `Xoá tài khoản ${selfUser.name}`,
    });
    expect(button).toBeDisabled();
    const describedBy = button.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy ?? '')?.textContent).toContain(
      'Không thể thao tác trên chính mình.',
    );
  });

  it('opens the dialog focused on the checkbox and keeps confirm disabled until verified', async () => {
    renderTable();
    const opener = deletionButton(
      rowFor(activeUser.name ?? ''),
      activeUser.name ?? '',
    );
    fireEvent.click(opener);

    const dialog = screen.getByRole('dialog', {
      name: 'Xoá tài khoản người dưới 16 tuổi?',
    });
    expect(
      within(dialog).getByText(activeUser.name ?? '', { exact: false }),
    ).toBeTruthy();
    expect(within(dialog).getByText(activeUser.email)).toBeTruthy();
    expect(
      within(dialog).getByText(
        /Tài khoản bị khoá ngay và mọi phiên đăng nhập/u,
      ),
    ).toBeTruthy();

    const checkbox = within(dialog).getByLabelText(
      'Tôi đã xác minh người dùng dưới 16 tuổi.',
    );
    await waitFor(() => expect(checkbox).toHaveFocus());

    const confirm = within(dialog).getByRole('button', {
      name: 'Xoá tài khoản',
    });
    expect(confirm).toBeDisabled();
    fireEvent.click(checkbox);
    expect(confirm).toBeEnabled();
  });

  it('posts under_age, closes the dialog and announces the scheduled date', async () => {
    renderTable();
    const opener = deletionButton(
      rowFor(activeUser.name ?? ''),
      activeUser.name ?? '',
    );
    fireEvent.click(opener);
    const dialog = screen.getByRole('dialog', {
      name: 'Xoá tài khoản người dưới 16 tuổi?',
    });
    fireEvent.click(
      within(dialog).getByLabelText('Tôi đã xác minh người dùng dưới 16 tuổi.'),
    );
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Xoá tài khoản' }),
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/users/21/deletion-request',
      {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reason: 'under_age' }),
      },
    );
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Đã lên lịch xoá tài khoản M53 Active Target vào 09/11/2026 17:00.',
      ),
    );
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('asks for escalation copy on a deletion_pending row and confirms', async () => {
    renderTable();
    fireEvent.click(
      deletionButton(rowFor(pendingUser.name ?? ''), pendingUser.name ?? ''),
    );
    const dialog = screen.getByRole('dialog', {
      name: 'Xoá tài khoản người dưới 16 tuổi?',
    });
    expect(
      within(dialog).getByText(
        /Tài khoản đang chờ xoá theo yêu cầu của người dùng\./u,
      ),
    ).toBeTruthy();
    expect(within(dialog).getByText(/ngày xoá giữ nguyên/u)).toBeTruthy();

    fireEvent.click(
      within(dialog).getByLabelText('Tôi đã xác minh người dùng dưới 16 tuổi.'),
    );
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Xoá tài khoản' }),
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      '/api/admin/users/23/deletion-request',
    );
  });

  it('shows the Vietnamese conflict message inside the dialog and live region', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ error: { code: 'USER_DELETION_ALREADY_DUE' } }),
    });
    renderTable();
    fireEvent.click(
      deletionButton(rowFor(activeUser.name ?? ''), activeUser.name ?? ''),
    );
    const dialog = screen.getByRole('dialog', {
      name: 'Xoá tài khoản người dưới 16 tuổi?',
    });
    fireEvent.click(
      within(dialog).getByLabelText('Tôi đã xác minh người dùng dưới 16 tuổi.'),
    );
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Xoá tài khoản' }),
    );

    await waitFor(() =>
      expect(within(dialog).getByRole('alert')).toHaveTextContent(
        'Yêu cầu xoá đã đến hạn, không thể thay đổi.',
      ),
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Yêu cầu xoá đã đến hạn, không thể thay đổi.',
    );
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('closes on Escape and returns focus to the opener (TL-72)', async () => {
    renderTable();
    const opener = deletionButton(
      rowFor(suspendedUser.name ?? ''),
      suspendedUser.name ?? '',
    );
    fireEvent.click(opener);
    const dialog = dialogElement();
    expect(dialog.open).toBe(true);
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(dialog.open).toBe(false));
    await waitFor(() => expect(opener).toHaveFocus());
  });
});

describe('AdminUsersTable — AI chat access (M7.4d1)', () => {
  const NO_ACCESS = {
    userId: 21,
    granted: false,
    kind: null,
    grantedAt: null,
    revokedAt: null,
  };
  const GRANTED = {
    userId: 21,
    granted: true,
    kind: 'internal_test',
    grantedAt: '2026-12-09T03:00:00.000Z',
    revokedAt: null,
  };
  const REVOKED = {
    ...NO_ACCESS,
    kind: 'internal_test',
    grantedAt: '2026-12-09T03:00:00.000Z',
    revokedAt: '2026-12-09T04:00:00.000Z',
  };
  const URL = '/api/admin/users/21/ai-access';

  function ok(data: unknown) {
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true, data }),
    };
  }
  function fail(status: number, code?: string) {
    return { ok: false, status, json: async () => ({ error: { code } }) };
  }
  /** GET trả `read`, PUT trả `write`. */
  function serve(read: unknown, write: unknown = ok(GRANTED)) {
    fetchMock.mockImplementation(
      async (_path: string, init: { method: string }) =>
        init.method === 'GET' ? read : write,
    );
  }
  function puts() {
    return fetchMock.mock.calls.filter(([, init]) => init.method === 'PUT');
  }
  function aiButton(user: AdminUserRow) {
    return within(desktopTable()).getByRole('button', {
      name: `Quyền trợ lý AI của ${user.name}`,
    });
  }
  async function openFor(user: AdminUserRow, settledText: string | RegExp) {
    renderTable();
    const opener = aiButton(user);
    fireEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Quyền trợ lý AI' });
    await within(dialog).findByText(settledText);
    return { opener, dialog };
  }

  it('renders an enabled "Quyền AI" button with an aria-label on every row', () => {
    renderTable();
    for (const user of users) {
      expect(aiButton(user)).toBeEnabled();
      expect(aiButton(user)).toHaveTextContent(/^Quyền AI$/u);
    }
  });

  it('reads the access through the BFF on open: loading, then no access', async () => {
    serve(ok(NO_ACCESS));
    renderTable();
    fireEvent.click(aiButton(activeUser));
    const dialog = screen.getByRole('dialog', { name: 'Quyền trợ lý AI' });
    expect(within(dialog).getByText('Đang tải quyền trợ lý AI…')).toBeTruthy();
    expect(within(dialog).getByText(activeUser.email)).toBeTruthy();
    expect(
      await within(dialog).findByText('Chưa được cấp quyền.'),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(URL, {
      method: 'GET',
      credentials: 'same-origin',
    });
    expect(within(dialog).queryByText('Đang tải quyền trợ lý AI…')).toBeNull();
    expect(
      within(dialog).queryByRole('button', { name: 'Thu hồi quyền' }),
    ).toBeNull();
  });

  it('shows the kind and grant time of an existing access, with revoke only', async () => {
    serve(ok(GRANTED));
    const { dialog } = await openFor(
      activeUser,
      'Đang có quyền: Tài khoản thử nội bộ · cấp lúc 09/12/2026 10:00',
    );
    expect(
      within(dialog).getByRole('button', { name: 'Thu hồi quyền' }),
    ).toBeEnabled();
    expect(
      within(dialog).queryByRole('button', { name: 'Cấp quyền' }),
    ).toBeNull();
  });

  it('shows the revoke time of a revoked access and offers a new grant', async () => {
    serve(ok(REVOKED));
    const { dialog } = await openFor(
      activeUser,
      'Đã thu hồi lúc 09/12/2026 11:00.',
    );
    expect(
      within(dialog).getByRole('button', { name: 'Cấp quyền' }),
    ).toBeDisabled();
  });

  it('shows the load error and offers no grant or revoke', async () => {
    serve(fail(503));
    const { dialog } = await openFor(
      activeUser,
      'Không tải được quyền trợ lý AI. Thử lại sau.',
    );
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Không tải được quyền trợ lý AI. Thử lại sau.',
    );
    expect(
      within(dialog).queryByRole('button', { name: 'Cấp quyền' }),
    ).toBeNull();
    expect(
      within(dialog).queryByRole('button', { name: 'Thu hồi quyền' }),
    ).toBeNull();
  });

  it('keeps grant disabled and sends nothing until the confirmation is ticked', async () => {
    serve(ok(NO_ACCESS));
    const { dialog } = await openFor(activeUser, 'Chưa được cấp quyền.');
    const grant = within(dialog).getByRole('button', { name: 'Cấp quyền' });
    expect(grant).toBeDisabled();
    fireEvent.click(grant);
    const form = grant.closest('form');
    if (!form) throw new Error('grant form not found');
    fireEvent.submit(form);
    fireEvent.keyDown(within(dialog).getByLabelText('Loại tài khoản'), {
      key: 'Enter',
    });
    await Promise.resolve();
    expect(puts()).toHaveLength(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.click(
      within(dialog).getByLabelText(
        'Tôi xác nhận đây là tài khoản thử của người lớn, không chứa dữ liệu thật.',
      ),
    );
    expect(grant).toBeEnabled();
  });

  it('grants with the exact body, announces, closes and returns focus', async () => {
    serve(ok(NO_ACCESS), ok({ ...GRANTED, kind: 'committee_demo' }));
    const { opener, dialog } = await openFor(
      activeUser,
      'Chưa được cấp quyền.',
    );
    const kind = within(dialog).getByLabelText('Loại tài khoản');
    expect(
      within(kind)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Tài khoản thử nội bộ', 'Tài khoản demo hội đồng']);
    fireEvent.change(kind, { target: { value: 'committee_demo' } });
    fireEvent.click(
      within(dialog).getByLabelText(
        'Tôi xác nhận đây là tài khoản thử của người lớn, không chứa dữ liệu thật.',
      ),
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cấp quyền' }));

    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(fetchMock).toHaveBeenLastCalledWith(URL, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        granted: true,
        kind: 'committee_demo',
        confirmAdultTestAccount: true,
      }),
    });
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Đã cấp quyền trợ lý AI cho M53 Active Target (Tài khoản demo hội đồng).',
      ),
    );
    expect(dialogElement().open).toBe(false);
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it('revokes only after the confirmation step, then announces and returns focus', async () => {
    serve(ok(GRANTED), ok(REVOKED));
    const { opener, dialog } = await openFor(activeUser, /^Đang có quyền:/u);
    const revoke = within(dialog).getByRole('button', {
      name: 'Thu hồi quyền',
    });
    // findBy resolves on the commit; the first-load focus effect runs after it
    // and, if still pending at the click, would move focus off "Huỷ".
    await waitFor(() => expect(revoke).toHaveFocus());
    fireEvent.click(revoke);
    expect(within(dialog).getByText('Thu hồi quyền trợ lý AI?')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Huỷ' })).toHaveFocus();
    expect(
      within(dialog).getByText(
        'Người dùng sẽ không dùng được trợ lý AI ngay sau khi thu hồi. Lịch sử hội thoại vẫn được giữ.',
      ),
    ).toBeTruthy();
    expect(puts()).toHaveLength(0);

    // "Huỷ" ở bước xác nhận quay lại, không gửi gì và không đóng hộp.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Huỷ' }));
    expect(within(dialog).queryByText('Thu hồi quyền trợ lý AI?')).toBeNull();
    expect(dialogElement().open).toBe(true);
    expect(puts()).toHaveLength(0);

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Thu hồi quyền' }),
    );
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Xác nhận thu hồi' }),
    );
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(fetchMock).toHaveBeenLastCalledWith(URL, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ granted: false }),
    });
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Đã thu hồi quyền trợ lý AI của M53 Active Target.',
      ),
    );
    expect(dialogElement().open).toBe(false);
    await waitFor(() => expect(opener).toHaveFocus());
  });

  async function grantExpectingFailure(write: unknown) {
    serve(ok(NO_ACCESS), write);
    const { dialog } = await openFor(suspendedUser, 'Chưa được cấp quyền.');
    fireEvent.click(
      within(dialog).getByLabelText(
        'Tôi xác nhận đây là tài khoản thử của người lớn, không chứa dữ liệu thật.',
      ),
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cấp quyền' }));
    await waitFor(() => expect(puts()).toHaveLength(1));
    return dialog;
  }

  it.each([
    [
      409,
      'USER_NOT_ACTIVE',
      'Chỉ cấp được quyền cho tài khoản đang hoạt động.',
    ],
    [
      404,
      'USER_NOT_FOUND',
      'Không tìm thấy người dùng. Tải lại trang rồi thử lại.',
    ],
    [403, undefined, 'Bạn không có quyền thực hiện thao tác này.'],
    [503, undefined, 'Không thực hiện được thao tác. Thử lại sau.'],
  ])(
    'shows the message of a %i %s failure in the dialog and the live region',
    async (status, code, message) => {
      const dialog = await grantExpectingFailure(fail(status, code));
      await waitFor(() =>
        expect(within(dialog).getByRole('alert')).toHaveTextContent(message),
      );
      expect(screen.getByRole('status')).toHaveTextContent(message);
      expect(dialogElement().open).toBe(true);
      expect(router.refresh).not.toHaveBeenCalled();
    },
  );

  it('sends the admin to the login page on a 401', async () => {
    await grantExpectingFailure(fail(401));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/login'));
  });

  /** Như showModal() thật: lúc đang tải, focus nằm ở "Huỷ". */
  async function openOnCancel(settledText: string | RegExp) {
    renderTable();
    fireEvent.click(aiButton(activeUser));
    const dialog = screen.getByRole('dialog', { name: 'Quyền trợ lý AI' });
    within(dialog).getByRole('button', { name: 'Huỷ' }).focus();
    await within(dialog).findByText(settledText);
    return dialog;
  }

  it('moves focus to the kind select once a grantable state has loaded', async () => {
    serve(ok(NO_ACCESS));
    const dialog = await openOnCancel('Chưa được cấp quyền.');
    await waitFor(() =>
      expect(within(dialog).getByLabelText('Loại tài khoản')).toHaveFocus(),
    );
  });

  it('moves focus to "Thu hồi quyền" once a granted state has loaded', async () => {
    serve(ok(GRANTED));
    const dialog = await openOnCancel(/^Đang có quyền:/u);
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', { name: 'Thu hồi quyền' }),
      ).toHaveFocus(),
    );
  });

  it('keeps focus on "Huỷ" when the state fails to load', async () => {
    serve(fail(503));
    const dialog = await openOnCancel(
      'Không tải được quyền trợ lý AI. Thử lại sau.',
    );
    expect(within(dialog).getByRole('button', { name: 'Huỷ' })).toHaveFocus();
  });

  it('ignores Escape while a change is being sent', async () => {
    let answer: (value: unknown) => void = () => undefined;
    serve(
      ok(NO_ACCESS),
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { dialog } = await openFor(activeUser, 'Chưa được cấp quyền.');
    fireEvent.click(
      within(dialog).getByLabelText(
        'Tôi xác nhận đây là tài khoản thử của người lớn, không chứa dữ liệu thật.',
      ),
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cấp quyền' }));
    await waitFor(() => expect(puts()).toHaveLength(1));
    fireEvent(dialogElement(), new Event('cancel', { cancelable: true }));
    expect(dialogElement().open).toBe(true);
    answer(ok(GRANTED));
    await waitFor(() => expect(dialogElement().open).toBe(false));
  });

  it('re-reads the access after a change whose answer was lost', async () => {
    let reads = 0;
    fetchMock.mockImplementation(
      async (_path: string, init: { method: string }) =>
        init.method === 'PUT'
          ? fail(503)
          : ok((reads += 1) === 1 ? NO_ACCESS : GRANTED),
    );
    const { dialog } = await openFor(activeUser, 'Chưa được cấp quyền.');
    fireEvent.click(
      within(dialog).getByLabelText(
        'Tôi xác nhận đây là tài khoản thử của người lớn, không chứa dữ liệu thật.',
      ),
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cấp quyền' }));
    expect(await within(dialog).findByText(/^Đang có quyền:/u)).toBeTruthy();
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Không thực hiện được thao tác. Thử lại sau.',
    );
  });

  /** PUT trả 503; GET đầu trả `first`, các GET sau chờ `reread`. */
  function loseAnswer(first: unknown, reread: Promise<unknown>) {
    let reads = 0;
    fetchMock.mockImplementation(
      async (_path: string, init: { method: string }) =>
        init.method === 'PUT'
          ? fail(503)
          : (reads += 1) === 1
            ? ok(first)
            : reread,
    );
  }
  async function revokeLosingAnswer(reread: unknown) {
    loseAnswer(GRANTED, Promise.resolve(ok(reread)));
    const { dialog } = await openFor(activeUser, /^Đang có quyền:/u);
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Thu hồi quyền' }),
    );
    const confirm = within(dialog).getByRole('button', {
      name: 'Xác nhận thu hồi',
    });
    confirm.focus();
    fireEvent.click(confirm);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    return dialog;
  }

  it('drops the revoke step when the re-read after a lost revoke says revoked', async () => {
    const dialog = await revokeLosingAnswer(REVOKED);
    expect(
      await within(dialog).findByText('Đã thu hồi lúc 09/12/2026 11:00.'),
    ).toBeTruthy();
    expect(within(dialog).getByLabelText('Loại tài khoản')).toBeTruthy();
    expect(
      within(dialog).getByRole('button', { name: 'Cấp quyền' }),
    ).toBeTruthy();
    expect(within(dialog).queryByText('Thu hồi quyền trợ lý AI?')).toBeNull();
    expect(
      within(dialog).queryByRole('button', { name: 'Xác nhận thu hồi' }),
    ).toBeNull();
    // B4: the focus moves in an effect after the commit findBy saw.
    await waitFor(() =>
      expect(within(dialog).getByLabelText('Loại tài khoản')).toHaveFocus(),
    );
  });

  it('returns to the granted view when that re-read still says granted', async () => {
    const dialog = await revokeLosingAnswer(GRANTED);
    expect(
      await within(dialog).findByRole('button', { name: 'Thu hồi quyền' }),
    ).toBeTruthy();
    expect(within(dialog).getByText(/^Đang có quyền:/u)).toBeTruthy();
    expect(within(dialog).queryByText('Thu hồi quyền trợ lý AI?')).toBeNull();
    expect(
      within(dialog).queryByRole('button', { name: 'Xác nhận thu hồi' }),
    ).toBeNull();
    expect(within(dialog).queryByLabelText('Loại tài khoản')).toBeNull();
    // B4: the focus moves in an effect after the commit findBy saw.
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', { name: 'Thu hồi quyền' }),
      ).toHaveFocus(),
    );
  });

  it('moves focus to "Thu hồi quyền" when a lost grant is re-read as granted', async () => {
    loseAnswer(NO_ACCESS, Promise.resolve(ok(GRANTED)));
    const { dialog } = await openFor(activeUser, 'Chưa được cấp quyền.');
    fireEvent.click(
      within(dialog).getByLabelText(
        'Tôi xác nhận đây là tài khoản thử của người lớn, không chứa dữ liệu thật.',
      ),
    );
    const grant = within(dialog).getByRole('button', { name: 'Cấp quyền' });
    grant.focus();
    fireEvent.click(grant);
    const revoke = await within(dialog).findByRole('button', {
      name: 'Thu hồi quyền',
    });
    // GĐ5-TAIL B4: findBy resolves on the DOM commit; the focus is moved by
    // an effect that runs after it, later still on a loaded machine.
    await waitFor(() => expect(revoke).toHaveFocus());
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Không thực hiện được thao tác. Thử lại sau.',
    );
  });

  it('leaves focus where the admin is when the access is re-read', async () => {
    let answer: (value: unknown) => void = () => undefined;
    loseAnswer(
      NO_ACCESS,
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const dialog = await openOnCancel('Chưa được cấp quyền.');
    fireEvent.click(
      within(dialog).getByLabelText(
        'Tôi xác nhận đây là tài khoản thử của người lớn, không chứa dữ liệu thật.',
      ),
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cấp quyền' }));
    await within(dialog).findByRole('alert');
    const cancel = within(dialog).getByRole('button', { name: 'Huỷ' });
    cancel.focus();
    expect(cancel).toHaveFocus();
    answer(ok(GRANTED));
    await within(dialog).findByText(/^Đang có quyền:/u);
    expect(cancel).toHaveFocus();
  });

  it('does not read a kind label from the prototype chain', async () => {
    serve(ok({ ...GRANTED, kind: 'toString' }));
    await openFor(activeUser, 'Đang có quyền: — · cấp lúc 09/12/2026 10:00');
  });

  it('closes on Escape and returns focus to the opener', async () => {
    serve(ok(NO_ACCESS));
    const { opener, dialog } = await openFor(
      activeUser,
      'Chưa được cấp quyền.',
    );
    // GĐ5-TAIL B4: Esc once the dialog has settled (its first focus, an
    // effect after the commit, has run), as a person would press it.
    await waitFor(() =>
      expect(within(dialog).getByLabelText('Loại tài khoản')).toHaveFocus(),
    );
    fireEvent(dialogElement(), new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(dialogElement().open).toBe(false));
    await waitFor(() => expect(opener).toHaveFocus());
  });
});
