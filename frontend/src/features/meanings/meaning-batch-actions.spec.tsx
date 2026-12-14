import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const router = vi.hoisted(() => ({ refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

import { MeaningBatchActions } from './meaning-batch-actions';

const SHA = 'c'.repeat(64);
const batch = {
  id: 7,
  batchId: 'hsk1-vi-91',
  status: 'ready',
  entries: 4,
  dataSourceCode: 'HSK30_VI_HSK1_B91',
  contentSha256: SHA,
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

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
  router.refresh.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

function sentBody(call = 0) {
  return JSON.parse(
    String((fetchMock.mock.calls[call] as [string, RequestInit])[1].body),
  );
}

describe('MeaningBatchActions (M1.2a)', () => {
  it('approve needs the whole-batch checkbox and sends the hash', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      json({ success: true, data: { id: 7, selfApproved: true } }),
    );
    render(
      <MeaningBatchActions batch={batch} meaningsToShow={4} selfCreated />,
    );
    await user.click(screen.getByRole('button', { name: 'Duyệt lô' }));
    const dialog = screen.getByRole('dialog', { name: 'Duyệt lô hsk1-vi-91?' });
    expect(
      within(dialog).getByText(
        '4 nghĩa tiếng Việt sẽ hiện cho người học sau khi duyệt và ghi vào audit log.',
      ),
    ).toBeVisible();
    expect(within(dialog).getByRole('note')).toHaveTextContent(
      'Bạn là người tạo lô này.',
    );
    const submit = within(dialog).getByRole('button', { name: 'Duyệt lô' });
    expect(submit).toBeDisabled();
    await user.click(
      within(dialog).getByRole('checkbox', {
        name: 'Tôi đã kiểm tra toàn bộ 4 nghĩa trong lô',
      }),
    );
    await user.click(submit);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/admin/meanings/7/approve');
    expect(sentBody()).toEqual({ contentSha256: SHA, confirmed: true });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Đã duyệt lô hsk1-vi-91 và ghi audit log.',
    );
    expect(router.refresh).toHaveBeenCalled();
  });

  it('no self-approval warning when someone else created the batch; maps IMPORT_FAILED', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      json(
        { success: false, error: { code: 'MEANING_BATCH_IMPORT_FAILED' } },
        409,
      ),
    );
    render(
      <MeaningBatchActions
        batch={batch}
        meaningsToShow={4}
        selfCreated={false}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Duyệt lô' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).queryByRole('note')).toBeNull();
    await user.click(within(dialog).getByRole('checkbox'));
    await user.click(within(dialog).getByRole('button', { name: 'Duyệt lô' }));
    // 409: dialog đóng (không bấm lại trên dữ liệu cũ), lỗi hiện ở trang.
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'Không nạp được lô; chưa có nghĩa nào được ghi.',
    );
    expect(dialog).not.toContainElement(alert);
    expect(screen.queryByRole('checkbox')).toBeNull();
    // Chi tiết lô đọc lại `lastError` mới.
    expect(router.refresh).toHaveBeenCalled();
    // Mở lại: checkbox chưa tick, nút duyệt bị khoá, lỗi cũ đã xoá.
    await user.click(screen.getByRole('button', { name: 'Duyệt lô' }));
    expect(within(dialog).getByRole('checkbox')).not.toBeChecked();
    expect(
      within(dialog).getByRole('button', { name: 'Duyệt lô' }),
    ).toBeDisabled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says how many words are skipped when fewer meanings are created than entries', async () => {
    const user = userEvent.setup();
    render(
      <MeaningBatchActions
        batch={{ ...batch, entries: 3 }}
        meaningsToShow={2}
        selfCreated={false}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Duyệt lô' }));
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText(
        '2 nghĩa mới sẽ hiện cho người học sau khi duyệt và ghi vào audit log; 1 từ đã có nghĩa từ nguồn này hoặc không tìm thấy từ sẽ được bỏ qua.',
      ),
    ).toBeVisible();
    expect(
      within(dialog).getByRole('checkbox', {
        name: 'Tôi đã kiểm tra toàn bộ 3 nghĩa trong lô',
      }),
    ).toBeVisible();
  });

  it('reject requires a 3..500 note', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      json({ success: true, data: { id: 7, status: 'cancelled' } }),
    );
    render(
      <MeaningBatchActions
        batch={batch}
        meaningsToShow={4}
        selfCreated={false}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Từ chối lô' }));
    const dialog = screen.getByRole('dialog', {
      name: 'Từ chối lô hsk1-vi-91?',
    });
    await user.type(within(dialog).getByLabelText('Ghi chú từ chối *'), 'ab');
    await user.click(
      within(dialog).getByRole('button', { name: 'Từ chối lô' }),
    );
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Nhập 3–500 ký tự.',
    );
    expect(fetchMock).not.toHaveBeenCalled();
    await user.type(
      within(dialog).getByLabelText('Ghi chú từ chối *'),
      'c sai',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Từ chối lô' }),
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/admin/meanings/7/reject');
    expect(sentBody()).toEqual({ note: 'abc sai' });
  });

  it('rollback is aria-disabled with a reason until the batch is approved', () => {
    render(
      <MeaningBatchActions
        batch={batch}
        meaningsToShow={4}
        selfCreated={false}
      />,
    );
    const rollback = screen.getByRole('button', { name: 'Hoàn tác lô' });
    expect(rollback).toHaveAttribute('aria-disabled', 'true');
    expect(rollback).toHaveAttribute('title', 'Chỉ hoàn tác được lô đã duyệt');
    expect(
      screen.getByText(/lô chưa duyệt không có gì để hoàn tác/u),
    ).toBeVisible();
  });

  it('a rolled-back batch does not claim it was never approved', () => {
    render(
      <MeaningBatchActions
        batch={{ ...batch, status: 'rolled_back' }}
        meaningsToShow={4}
        selfCreated={false}
      />,
    );
    expect(screen.getByRole('button', { name: 'Hoàn tác lô' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.queryByText(/lô chưa duyệt/u)).toBeNull();
  });

  it('rollback of an approved batch needs a reason and sends the data source code', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      json({
        success: true,
        data: {
          dataSourceCode: batch.dataSourceCode,
          importJobId: 7,
          counts: { meanings: 4, examples: 5 },
        },
      }),
    );
    render(
      <MeaningBatchActions
        batch={{ ...batch, status: 'completed' }}
        meaningsToShow={4}
        selfCreated={false}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Duyệt lô' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Từ chối lô' })).toBeNull();
    await user.click(
      screen.getByRole('button', { name: 'Hoàn tác lô hsk1-vi-91' }),
    );
    const dialog = screen.getByRole('dialog', {
      name: 'Hoàn tác lô hsk1-vi-91?',
    });
    expect(dialog).toHaveTextContent(
      'gỡ toàn bộ nghĩa tiếng Việt và câu ví dụ',
    );
    const confirm = within(dialog).getByRole('button', { name: 'Hoàn tác lô' });
    expect(confirm).toHaveClass('adm-btn--danger');
    await user.click(confirm);
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Nhập 3–500 ký tự.',
    );
    expect(fetchMock).not.toHaveBeenCalled();
    await user.type(
      within(dialog).getByLabelText('Lý do hoàn tác *'),
      'dịch sai',
    );
    await user.click(confirm);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/admin/meanings/rollback');
    expect(sentBody()).toEqual({
      dataSourceCode: 'HSK30_VI_HSK1_B91',
      reason: 'dịch sai',
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Đã hoàn tác lô hsk1-vi-91: gỡ 4 nghĩa và 5 câu ví dụ.',
    );
  });
});
