import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { WordListItem } from './content-contract';
import { WordTable } from './word-table';

function word(id: number, patch: Partial<WordListItem> = {}): WordListItem {
  return {
    id,
    hanzi: '旅行',
    pinyin: 'lu: xing',
    pinyinTone: 'lu:3 xing2',
    status: 'published',
    updatedAt: '2026-12-11T08:12:00.000Z',
    meaningVi: 'du lịch',
    meaningEn: 'to travel',
    levels: ['HSK3', 'HSK7_9'],
    hasAudio: true,
    latestRevision: null,
    ...patch,
  };
}

describe('WordTable (M5.4, Q460)', () => {
  it('renders the mockup columns without bulk selection or meaning batches', () => {
    render(
      <WordTable
        words={[
          word(1),
          word(2, {
            hanzi: '航班',
            meaningVi: null,
            hasAudio: false,
            status: 'draft',
          }),
        ]}
      />,
    );
    const table = screen.getByRole('table');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual([
      'Chữ Hán',
      'Pinyin',
      'Nghĩa tiếng Việt',
      'Nghĩa tiếng Anh',
      'HSK',
      'Audio',
      'Trạng thái',
      'Cập nhật',
      'Thao tác',
    ]);
    const first = within(table).getByRole('row', {
      name: 'Từ 旅行 lu:3 xing2',
    });
    expect(first).toHaveTextContent('HSK 3, HSK 7–9');
    expect(first).toHaveTextContent('Có audio');
    expect(first).toHaveTextContent('Đã xuất bản');
    expect(first).toHaveTextContent('11/12/2026 15:12');
    const second = within(table).getByRole('row', {
      name: 'Từ 航班 lu:3 xing2',
    });
    expect(second).toHaveTextContent('Không có audio');
    expect(second).toHaveTextContent('Bản nháp');
    expect(
      within(first).getByRole('link', { name: 'Sửa từ 旅行 lu:3 xing2' }),
    ).toHaveAttribute('href', '/admin/words/1');
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.queryByText(/duyệt nghĩa|lô nghĩa/iu)).toBeNull();
  });

  it('names rows and edit links by hanzi and reading so homographs stay distinct', () => {
    render(
      <WordTable
        words={[
          word(1, { hanzi: '行', pinyin: 'hang', pinyinTone: 'hang2' }),
          word(2, { hanzi: '行', pinyin: 'xing', pinyinTone: 'xing2' }),
        ]}
      />,
    );
    const table = screen.getByRole('table');
    expect(
      within(table).getByRole('link', { name: 'Sửa từ 行 hang2' }),
    ).toHaveAttribute('href', '/admin/words/1');
    expect(
      within(table).getByRole('link', { name: 'Sửa từ 行 xing2' }),
    ).toHaveAttribute('href', '/admin/words/2');
    expect(
      within(table).getByRole('row', { name: 'Từ 行 xing2' }),
    ).toBeInTheDocument();
  });

  it('shows the empty state with a reset link', () => {
    render(<WordTable words={[]} />);
    expect(
      screen.getByText('Không có từ nào phù hợp với bộ lọc.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xoá lọc' })).toHaveAttribute(
      'href',
      '/admin/words',
    );
  });
});
