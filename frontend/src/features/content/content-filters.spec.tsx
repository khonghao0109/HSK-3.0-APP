import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ContentFilters } from './content-filters';
import { parseContentQuery } from './content-query';

describe('ContentFilters courseUnitId (M5.4 "Xem bài" của đơn vị)', () => {
  it('shows that the list is narrowed to a unit, keeps it on submit and links to drop only that filter', () => {
    const { container } = render(
      <ContentFilters
        query={parseContentQuery({ courseUnitId: '7', status: 'draft' })}
        levels={[]}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Đang lọc theo đơn vị #7.',
    );
    expect(screen.getByRole('link', { name: 'Bỏ lọc đơn vị' })).toHaveAttribute(
      'href',
      '/admin/content?page=1&limit=20&status=draft',
    );
    expect(
      container.querySelector('input[type="hidden"][name="courseUnitId"]'),
    ).toHaveValue('7');
  });

  it('has no unit note or hidden field without the filter or on the story tab', () => {
    const { container } = render(
      <>
        <ContentFilters query={parseContentQuery({})} levels={[]} />
        <ContentFilters
          query={parseContentQuery({ courseUnitId: '7', type: 'story' })}
          levels={[]}
        />
      </>,
    );
    expect(screen.queryByRole('status')).toBeNull();
    expect(container.querySelector('input[name="courseUnitId"]')).toBeNull();
  });
});
