import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
}));

import { MeaningBatchTable } from './meaning-batch-table';
import type { MeaningBatchRow } from './meanings-values';

function row(overrides: Partial<MeaningBatchRow>): MeaningBatchRow {
  return {
    id: 1,
    batchId: 'hsk1-vi-01',
    dataSourceCode: 'HSK30_VI_HSK1_B01',
    fileName: 'batch-01.json',
    entries: 100,
    createdBy: { id: 1, name: 'Nguyễn Thu Hà' },
    createdAt: '2026-12-11T08:40:00.000Z',
    status: 'ready',
    reviewer: null,
    reviewedAt: null,
    origin: 'cms',
    ...overrides,
  };
}

describe('MeaningBatchTable (M1.2a)', () => {
  it('maps every backend status, shows CLI source, Q95 dates and reviewer', () => {
    render(
      <MeaningBatchTable
        rows={[
          row({ id: 6, batchId: 'hsk1-vi-06' }),
          row({
            id: 5,
            batchId: 'hsk1-vi-05',
            status: 'completed',
            reviewer: 'Đỗ Văn Khoa',
            reviewedAt: '2026-12-10',
          }),
          row({ id: 4, batchId: 'hsk1-vi-04', status: 'rolled_back' }),
          row({ id: 3, batchId: 'hsk1-vi-03', status: 'failed' }),
          row({ id: 2, batchId: 'hsk1-vi-02', status: 'cancelled' }),
          row({
            id: null,
            batchId: 'hsk1-vi-01',
            status: 'approved',
            origin: 'cli',
            createdBy: null,
            fileName: null,
          }),
        ]}
      />,
    );
    const table = screen.getByRole('table', {
      name: 'Danh sách lô nghĩa tiếng Việt',
    });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(
      rows.map((r) => within(r).getAllByRole('cell')[3]?.textContent),
    ).toEqual([
      'Chờ duyệt',
      'Đã duyệt',
      'Đã hoàn tác',
      'Lỗi',
      'Đã từ chối',
      'Đã duyệt',
    ]);
    expect(within(rows[0]!).getByText('11/12/2026 15:40')).toBeVisible();
    expect(within(rows[1]!).getByText('Đỗ Văn Khoa')).toBeVisible();
    expect(within(rows[1]!).getByText('10/12/2026')).toBeVisible();
    expect(
      within(rows[0]!).getByRole('link', {
        name: 'Xem chi tiết lô hsk1-vi-06',
      }),
    ).toHaveAttribute('href', '/admin/meanings/6');
    // Lô CLI: không có job nên không có chi tiết, nhưng hoàn tác được.
    expect(within(rows[5]!).getByText('CLI')).toBeVisible();
    expect(within(rows[5]!).queryByRole('link')).toBeNull();
    expect(
      within(rows[5]!).getByRole('button', { name: 'Hoàn tác lô hsk1-vi-01' }),
    ).toBeVisible();
    expect(
      within(rows[1]!).getByRole('button', { name: 'Hoàn tác lô hsk1-vi-05' }),
    ).toBeVisible();
    for (const index of [0, 2, 3, 4]) {
      expect(within(rows[index]!).queryByRole('button')).toBeNull();
    }
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('offers rollback only for HSK30_VI_HSK1_Bnn sources', () => {
    render(
      <MeaningBatchTable
        rows={[
          row({
            id: 9,
            status: 'completed',
            dataSourceCode: 'HSK30_VI_HSK2_B01',
          }),
          row({
            id: null,
            batchId: 'legacy',
            status: 'approved',
            origin: 'cli',
            dataSourceCode: 'HSK30_VI_HSK1_B100',
          }),
        ]}
      />,
    );
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows an empty state', () => {
    render(<MeaningBatchTable rows={[]} />);
    expect(screen.getByText('Chưa có lô nghĩa nào.')).toBeVisible();
  });
});
