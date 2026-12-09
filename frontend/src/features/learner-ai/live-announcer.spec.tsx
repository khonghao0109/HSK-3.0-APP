import { act, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useLiveAnnouncer } from './live-announcer';

describe('useLiveAnnouncer', () => {
  it('puts each announced text into a polite status region, repeats included', () => {
    const { result } = renderHook(() => useLiveAnnouncer());
    const { rerender } = render(result.current.region);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent(/^$/u);
    act(() => result.current.announce('Câu trả lời xong'));
    rerender(result.current.region);
    const first = status.firstElementChild;
    expect(status).toHaveTextContent('Câu trả lời xong');
    act(() => result.current.announce('Câu trả lời xong'));
    rerender(result.current.region);
    expect(status.firstElementChild).not.toBe(first);
    expect(status).toHaveTextContent(/^Câu trả lời xong$/u);
  });
});
