import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
}));

import { MeaningBatchDetailView } from './meaning-batch-detail';
import type { MeaningBatchDetail } from './meanings-values';

const SHA = '0123456789abcdef'.repeat(4);

function detail(
  overrides: Partial<MeaningBatchDetail> = {},
): MeaningBatchDetail {
  return {
    id: 7,
    batchId: 'hsk1-vi-91',
    dataSourceCode: 'HSK30_VI_HSK1_B91',
    fileName: 'batch-91.json',
    entries: 3,
    createdBy: { id: 5, name: 'Nguyễn Thu Hà' },
    createdAt: '2026-12-11T08:40:00.000Z',
    status: 'ready',
    reviewer: null,
    reviewedAt: null,
    origin: 'cms',
    contentSha256: SHA,
    issues: [],
    lastError: null,
    rejection: null,
    rollback: null,
    reviewedBy: null,
    batch: { lessons: [1, 2] },
    plan: { meaningsToCreate: 2, examplesToCreate: 3 },
    planError: null,
    diff: [
      {
        hanzi: '我',
        pinyin: 'wǒ',
        wordId: 1,
        current: [
          {
            order: 1,
            meaningVi: null,
            meaningEn: 'I; me',
            source: 'CC_CEDICT',
          },
        ],
        proposed: { meaningVi: 'tôi, mình', partOfSpeech: 'đại từ' },
        change: 'new',
        examples: 2,
      },
      {
        hanzi: '你',
        pinyin: 'nǐ',
        wordId: 2,
        current: [
          {
            order: 2,
            meaningVi: 'bạn',
            meaningEn: null,
            source: 'HSK30_VI_HSK1_B91',
          },
        ],
        proposed: { meaningVi: 'bạn', partOfSpeech: 'đại từ' },
        change: 'same-source-exists',
        examples: 1,
      },
      {
        hanzi: '鬣',
        pinyin: 'liè',
        wordId: null,
        current: [],
        proposed: { meaningVi: 'bờm', partOfSpeech: 'danh từ' },
        change: 'unresolved',
        examples: 1,
      },
    ],
    ...overrides,
  };
}

describe('MeaningBatchDetailView (M1.2a)', () => {
  it('shows summary, short hash and the per-word diff without checkboxes', () => {
    render(<MeaningBatchDetailView detail={detail()} sessionAdminId={9} />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Chi tiết lô hsk1-vi-91' }),
    ).toBeVisible();
    expect(
      screen.getByText('3 từ · HSK 1 · tạo 11/12/2026 15:40'),
    ).toBeVisible();
    const hash = screen.getByText('0123456789ab…');
    expect(hash).toHaveAttribute('title', SHA);
    expect(screen.getByText('Hash nội dung (SHA-256)')).toBeVisible();

    const table = screen.getByRole('table', {
      name: 'Nghĩa đề xuất của từng từ trong lô',
    });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(3);
    expect(within(rows[0]!).getByText('I; me')).toBeVisible();
    expect(within(rows[0]!).getByText('CC_CEDICT')).toBeVisible();
    expect(within(rows[0]!).getByText('tôi, mình')).toBeVisible();
    expect(within(rows[0]!).getByText('Mới')).toBeVisible();
    expect(within(rows[1]!).getByText('Đã có từ nguồn này')).toBeVisible();
    expect(within(rows[2]!).getByText('Chưa có nghĩa')).toBeVisible();
    expect(within(rows[2]!).getByText('Không tìm thấy từ')).toBeVisible();
    expect(screen.queryByRole('checkbox')).toBeNull();
    // Người khác tạo: không cảnh báo tự duyệt.
    expect(screen.queryByText(/Bạn là người tạo lô này/u)).toBeNull();
  });

  it('shows issues, last error and rollback reason of a failed batch', () => {
    render(
      <MeaningBatchDetailView
        detail={detail({
          status: 'failed',
          issues: [
            {
              code: 'meaning_blank',
              path: 'entries[1].meaningVi',
              message: 'rỗng',
            },
          ],
          lastError: 'nguồn đã nạp nội dung khác',
          rollback: {
            by: 5,
            at: '2026-12-11T09:00:00.000Z',
            reason: 'dịch sai nghĩa',
            counts: { examples: 1, meanings: 1 },
          },
        })}
        sessionAdminId={5}
      />,
    );
    const issues = screen.getByRole('table', { name: 'Lỗi trong lô' });
    expect(within(issues).getByText('entries[1].meaningVi')).toBeVisible();
    expect(screen.getByText(/nguồn đã nạp nội dung khác/u)).toBeVisible();
    expect(screen.getByText(/dịch sai nghĩa/u)).toBeVisible();
    // Lô không còn chờ duyệt: không nhắc "nên để người khác kiểm tra".
    expect(screen.queryByText(/Bạn là người tạo lô này/u)).toBeNull();
  });

  it('lets a keyboard user scroll the diff and the issues tables', () => {
    render(
      <MeaningBatchDetailView
        detail={detail({
          status: 'failed',
          issues: [{ path: 'words[0]', code: 'WORD_NOT_FOUND', message: 'x' }],
        })}
        sessionAdminId={9}
      />,
    );
    expect(
      screen.getByRole('region', {
        name: 'Nghĩa đề xuất của từng từ trong lô',
      }),
    ).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('group', { name: 'Lỗi trong lô' })).toHaveAttribute(
      'tabindex',
      '0',
    );
  });

  it('warns the creator while the batch is waiting for review', () => {
    render(<MeaningBatchDetailView detail={detail()} sessionAdminId={5} />);
    expect(
      screen.getByText(
        'Bạn là người tạo lô này: nên để người duyệt khác kiểm tra trước khi duyệt.',
      ),
    ).toBeVisible();
  });
});
