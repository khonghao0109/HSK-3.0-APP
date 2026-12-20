import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SkipLink } from './skip-link';

function frame(main = <main>Bài học</main>) {
  render(
    <>
      <SkipLink />
      <nav>
        <button type="button">Trang chủ</button>
      </nav>
      <div id="noi-dung">{main}</div>
    </>,
  );
  return screen.getByRole('link', { name: 'Đến nội dung chính' });
}

describe('SkipLink (L-F2a)', () => {
  it('moves the focus to <main>, which is focusable only meanwhile', () => {
    const link = frame();
    const main = screen.getByRole('main');
    link.focus();
    expect(fireEvent.click(link)).toBe(false);
    expect(main).toHaveFocus();
    expect(main).toHaveAttribute('tabindex', '-1');
    // Another window: the focus stays parked for the way back.
    fireEvent.blur(main);
    expect(main).toHaveAttribute('tabindex', '-1');
    link.focus();
    expect(main).not.toHaveAttribute('tabindex');
  });

  it('keeps the tabindex a page gave to its own <main>', () => {
    const link = frame(<main tabIndex={-1}>Ôn tập</main>);
    const main = screen.getByRole('main');
    fireEvent.click(link);
    expect(main).toHaveFocus();
    fireEvent.blur(main);
    expect(main).toHaveAttribute('tabindex', '-1');
  });

  it('is a plain link to the content until the script runs', () => {
    expect(frame()).toHaveAttribute('href', '#noi-dung');
  });
});
