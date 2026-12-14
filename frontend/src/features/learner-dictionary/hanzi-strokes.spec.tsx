import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LearnerToastProvider } from '@/features/learner-shell/learner-toast';

import { HanziStrokes, STROKE_STEP_MS } from './hanzi-strokes';

const strokes = ['M 1 1 Z', 'M 2 2 Z', 'M 3 3 Z'];

function show() {
  render(
    <LearnerToastProvider>
      <HanziStrokes hanzi="大" strokes={strokes} credit="Nguồn nét">
        <p>大 dà</p>
      </HanziStrokes>
    </LearnerToastProvider>,
  );
}
const board = () => screen.getByRole('img');
const classes = () =>
  Array.from(board().querySelectorAll('g path')).map((path) =>
    path.getAttribute('class'),
  );
const thumb = (n: number) => screen.getByRole('button', { name: `Nét ${n}` });
const toasts = () =>
  Array.from(document.querySelectorAll('.toast')).map((t) => t.textContent);

describe('Thứ tự nét (M3.4d, mẫu hanzi.html)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('starts on the first stroke and lists every stroke without a stroke name (Q465)', () => {
    show();
    expect(board()).toHaveAccessibleName('Ô lưới mễ và chữ 大, nét 1 trên 3');
    expect(classes()).toEqual(['is-now', 'is-next', 'is-next']);
    const list = screen.getByRole('list', { name: 'Danh sách 3 nét' });
    expect(within(list).getAllByRole('button')).toHaveLength(3);
    // Thumbnail 2 shows the glyph up to its stroke.
    expect(thumb(2).querySelectorAll('path')).toHaveLength(2);
    expect(screen.getByText('Nguồn nét')).toBeInTheDocument();
  });

  it('a tap on a stroke, "Nét tiếp" and "Viết lại" move the current stroke', () => {
    show();
    fireEvent.click(thumb(2));
    expect(classes()).toEqual(['is-done', 'is-now', 'is-next']);
    expect(thumb(2)).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Nét tiếp' }));
    expect(classes()).toEqual(['is-done', 'is-done', 'is-now']);
    fireEvent.click(screen.getByRole('button', { name: 'Nét tiếp' }));
    expect(toasts()).toEqual(['Đã hết 3 nét của chữ này.']);
    expect(thumb(3)).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Viết lại' }));
    expect(
      screen.getByText('Đã xoá nét, viết lại từ đầu.'),
    ).toBeInTheDocument();
    expect(classes()).toEqual(['is-now', 'is-next', 'is-next']);
  });

  it('"Phát hoạt hình" plays from the first stroke to the last, then stops and says so', () => {
    show();
    fireEvent.click(thumb(3));
    fireEvent.click(screen.getByRole('button', { name: 'Phát hoạt hình' }));
    expect(board()).toHaveAccessibleName(/nét 1 trên 3/);
    act(() => vi.advanceTimersByTime(STROKE_STEP_MS));
    expect(board()).toHaveAccessibleName(/nét 2 trên 3/);
    act(() => vi.advanceTimersByTime(STROKE_STEP_MS));
    act(() => vi.advanceTimersByTime(STROKE_STEP_MS));
    expect(board()).toHaveAccessibleName(/nét 3 trên 3/);
    expect(
      screen.getByRole('button', { name: 'Phát hoạt hình' }),
    ).toHaveAttribute('aria-pressed', 'false');
    expect(toasts()).toEqual(['Đã phát xong 3 nét của chữ 大']);
  });

  it('"Dừng hoạt hình" and a tap on a stroke stop the animation', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Phát hoạt hình' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dừng hoạt hình' }));
    act(() => vi.advanceTimersByTime(STROKE_STEP_MS * 3));
    expect(board()).toHaveAccessibleName(/nét 1 trên 3/);
    fireEvent.click(screen.getByRole('button', { name: 'Phát hoạt hình' }));
    fireEvent.click(thumb(2));
    act(() => vi.advanceTimersByTime(STROKE_STEP_MS * 3));
    expect(board()).toHaveAccessibleName(/nét 2 trên 3/);
  });

  it('with reduced motion "Phát hoạt hình" shows every stroke at once; stepping still works', () => {
    const reduce = (matches: boolean) =>
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: matches && query === '(prefers-reduced-motion: reduce)',
      }));
    reduce(true);
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Phát hoạt hình' }));
    expect(classes()).toEqual(['is-done', 'is-done', 'is-now']);
    expect(toasts()).toEqual(['Đã phát xong 3 nét của chữ 大']);
    expect(
      screen.getByRole('button', { name: 'Phát hoạt hình' }),
    ).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(thumb(1));
    act(() => vi.advanceTimersByTime(STROKE_STEP_MS * 3));
    expect(classes()).toEqual(['is-now', 'is-next', 'is-next']);

    // Turned on while the strokes are playing: no further step.
    reduce(false);
    fireEvent.click(screen.getByRole('button', { name: 'Phát hoạt hình' }));
    expect(classes()).toEqual(['is-now', 'is-next', 'is-next']);
    reduce(true);
    act(() => vi.advanceTimersByTime(STROKE_STEP_MS));
    expect(classes()).toEqual(['is-done', 'is-done', 'is-now']);
  });

  it('"Luyện tập viết" is an app feature (Q457)', () => {
    show();
    const [button] = screen.getAllByRole('button', { name: /Luyện tập viết/ });
    fireEvent.click(button as HTMLElement);
    expect(toasts()).toEqual(['Tính năng này dùng trên app Hán Lộ.']);
  });
});
