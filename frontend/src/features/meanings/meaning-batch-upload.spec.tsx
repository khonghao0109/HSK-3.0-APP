import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const router = vi.hoisted(() => ({ refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

import { MeaningBatchUpload } from './meaning-batch-upload';

const BATCH = { schemaVersion: 1, batchId: 'hsk1-vi-91', entries: [] };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function uploaded(overrides: Record<string, unknown> = {}) {
  return {
    success: true,
    data: {
      id: 7,
      batchId: 'hsk1-vi-91',
      status: 'ready',
      issues: [],
      idempotent: false,
      ...overrides,
    },
  };
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  router.refresh.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

async function pick(content: string, name = 'batch-91.json') {
  // applyAccept=false: thử cả tệp mà ô chọn tệp (accept=.json) lẽ ra lọc bỏ.
  const user = userEvent.setup({ applyAccept: false });
  render(<MeaningBatchUpload />);
  await user.upload(
    screen.getByLabelText('Tệp lô nghĩa (.json)'),
    new File([content], name, { type: 'application/json' }),
  );
  await user.click(screen.getByRole('button', { name: 'Tải lô lên' }));
}

describe('MeaningBatchUpload (M1.2a)', () => {
  it('posts the batch with a fresh Idempotency-Key each time, then links to the batch', async () => {
    fetchMock.mockResolvedValue(json(uploaded()));
    await pick(JSON.stringify(BATCH));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Đã tải lô hsk1-vi-91 lên, đang chờ duyệt.',
    );
    expect(screen.getByRole('link', { name: 'Xem chi tiết' })).toHaveAttribute(
      'href',
      '/admin/meanings/7',
    );
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/admin/meanings');
    expect(JSON.parse(String(init.body))).toEqual({
      fileName: 'batch-91.json',
      batch: BATCH,
    });
    const key = new Headers(init.headers).get('idempotency-key');
    expect(key).toMatch(/^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/u);
    expect(router.refresh).toHaveBeenCalled();

    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Tải lô lên' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const second = new Headers(
      (fetchMock.mock.calls[1] as [string, RequestInit])[1].headers,
    ).get('idempotency-key');
    expect(second).not.toBe(key);
  });

  it('lists the issues of a failed batch', async () => {
    fetchMock.mockResolvedValue(
      json(
        uploaded({
          status: 'failed',
          issues: [
            {
              code: 'word_not_found',
              path: 'entries[0]',
              message: '(我, wo) không phải cách đọc HSK1',
            },
          ],
        }),
      ),
    );
    await pick(JSON.stringify(BATCH));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Lô hsk1-vi-91 có 1 lỗi',
    );
    const table = screen.getByRole('table', { name: 'Lỗi trong lô' });
    expect(within(table).getByText('entries[0]')).toBeVisible();
    expect(within(table).getByText('word_not_found')).toBeVisible();
  });

  it('stops an oversize file before sending', async () => {
    await pick(JSON.stringify({ note: '我'.repeat(34_000) }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Lô quá lớn: nội dung gửi đi tối đa 100 KB',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [
      'a non-.json file',
      JSON.stringify(BATCH),
      'batch-91.txt',
      'Chỉ nhận tệp .json.',
    ],
    ['broken JSON', '{', 'batch-91.json', 'Tệp JSON không hợp lệ.'],
    [
      'a JSON array',
      '[]',
      'batch-91.json',
      'Tệp phải là một lô nghĩa (đối tượng JSON).',
    ],
  ])('stops %s before sending', async (_case, content, name, message) => {
    await pick(content, name);
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('asks for a file when none is chosen', async () => {
    const user = userEvent.setup();
    render(<MeaningBatchUpload />);
    await user.click(screen.getByRole('button', { name: 'Tải lô lên' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Chọn tệp .json trước khi tải lên.',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps a duplicate batch to a Vietnamese sentence', async () => {
    fetchMock.mockResolvedValue(
      json({ success: false, error: { code: 'MEANING_BATCH_DUPLICATE' } }, 409),
    );
    await pick(JSON.stringify(BATCH));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Lô có cùng nội dung đang chờ duyệt hoặc đã được nạp.',
    );
  });
});
