import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TestBuilderScreen } from './test-builder-screen';
import type { AdminTestDetail } from './test-values';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const TEST: AdminTestDetail = {
  id: 5,
  title: 'Đề A',
  levelId: 1,
  levelCode: 'HSK1',
  duration: 30,
  passScore: null,
  instruction: null,
  status: 'draft',
  publishedAt: null,
  createdAt: '2026-12-14T00:00:00.000Z',
  updatedAt: '2026-12-14T00:00:00.000Z',
  sectionCount: 1,
  questionCount: 0,
  maxScore: 100,
  version: 1,
  skills: ['reading'],
  sections: [
    {
      id: 1,
      skill: 'reading',
      title: 'Đọc',
      instruction: null,
      orderIndex: 1,
      questionCount: 0,
      groups: [],
    },
  ],
};
const STALE = 'Đề vừa được người khác sửa. Tải lại để xem bản mới nhất.';
const RETRY = 'Máy chủ tạm thời không phản hồi. Hãy thử lại.';

let mutationCode: string;

beforeEach(() => {
  for (const name of ['showModal', 'close'] as const) {
    Object.defineProperty(HTMLDialogElement.prototype, name, {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.open = name === 'showModal';
      },
    });
  }
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init?: RequestInit) =>
      Promise.resolve(
        init?.method && init.method !== 'GET'
          ? Response.json(
              { success: false, error: { code: mutationCode } },
              { status: 409 },
            )
          : Response.json({ success: true, data: [], meta: {} }),
      ),
    ),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** FIX1: a lost race (retry) is not the same as a stale copy (reload). */
describe('TestBuilderScreen 409', () => {
  it.each([
    ['CONTENT_CONCURRENT_UPDATE', RETRY],
    ['TEST_CONCURRENT_UPDATE', STALE],
  ])('%s on save and on details', async (code, message) => {
    mutationCode = code;
    render(
      <TestBuilderScreen
        initialTest={TEST}
        options={{
          levels: [{ id: 1, code: 'HSK1' }],
          audio: [],
          image: [],
        }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Sửa thông tin đề' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thông tin' }));
    expect(await screen.findByText(message)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Xoá phần 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu cấu trúc' }));
    await vi.waitFor(() =>
      expect(screen.getAllByText(message)).toHaveLength(2),
    );
    // The unsaved removal survives, so saving again is possible.
    expect(screen.queryByRole('button', { name: 'Xoá phần 1' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Lưu cấu trúc' })).toBeEnabled();
  });

  it('asks to retry the publish, without the reload button, after a lost race', async () => {
    mutationCode = 'CONTENT_CONCURRENT_UPDATE';
    render(
      <TestBuilderScreen
        initialTest={TEST}
        options={{ levels: [], audio: [], image: [] }}
      />,
    );
    const [open] = screen.getAllByRole('button', { name: /^Xuất bản/u });
    if (!open) throw new Error('publish button missing');
    fireEvent.click(open);
    const dialog = await screen.findByRole('dialog', {
      name: 'Xuất bản đề thi',
    });
    const buttons = screen.getAllByRole('button', { name: 'Xuất bản đề thi' });
    const confirm = buttons.find((button) => dialog.contains(button));
    if (!confirm) throw new Error('confirm button missing');
    fireEvent.click(confirm);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không xuất bản được đề thi. Hãy thử lại.',
    );
    expect(screen.queryByRole('button', { name: 'Tải lại' })).toBeNull();
  });
});
