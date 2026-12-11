import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { VideoWordTable, wordSummary } from './video-detail';

const words = [
  {
    hanzi: '押金',
    pinyin: 'yājīn',
    meaningVi: 'tiền đặt cọc',
    levelCode: 'HSK7_9',
    status: 'linked' as const,
  },
  {
    hanzi: '退房',
    pinyin: null,
    meaningVi: null,
    levelCode: null,
    status: 'pending' as const,
  },
];

describe('video detail panels', () => {
  it('counts linked and pending words like the mockup', () => {
    expect(wordSummary(words)).toBe('2 từ · 1 từ đã gắn nghĩa, 1 từ chờ gắn.');
  });

  it('lists words with level and "Đã gắn"/"Chờ gắn", and an optional action', () => {
    render(
      <VideoWordTable
        words={words}
        action={(hanzi) => <button type="button">Gắn {hanzi}</button>}
      />,
    );
    const table = screen.getByRole('table', {
      name: 'Từ đã tách từ phụ đề video',
    });
    const [, linked, pending] = within(table).getAllByRole('row');
    expect(linked).toHaveTextContent('押金yājīntiền đặt cọcHSK 7–9Đã gắn');
    expect(pending).toHaveTextContent('退房———Chờ gắn');
    expect(
      within(pending as HTMLElement).getByRole('button', { name: 'Gắn 退房' }),
    ).toBeVisible();
  });
});
