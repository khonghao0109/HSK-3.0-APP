import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useRouter } from 'next/navigation';

import type { DictionarySearchItem } from '@/features/learner-dictionary/dictionary-contract';
import { SEARCH_DEBOUNCE_MS } from '@/features/learner-dictionary/dictionary-display';

import { LearnerTopbarSearch } from './learner-topbar-search';

vi.mock('next/navigation', () => ({ useRouter: vi.fn() }));

const push = vi.fn();

function word(
  id: number,
  hanzi: string,
  vi: string | null,
): DictionarySearchItem {
  return {
    id,
    hanzi,
    pinyin: 'han4 yu3',
    pinyinTone: 'han4 yu3',
    meanings: [{ en: 'x', vi }],
    level: 'HSK 1',
  };
}

const WORDS = [
  word(1, '汉语', 'tiếng Hán'),
  word(2, '韩愈', 'Hàn Dũ'),
  word(3, '韩语', 'tiếng Hàn'),
  word(4, '汉语拼音', null),
  word(5, '汉语水平考试', 'kỳ thi HSK'),
  word(6, '韩元', 'đồng won'),
  word(7, '汉字', 'chữ Hán'),
];

/** Fetch answered by hand; an aborted request rejects like the browser's. */
function deferredFetch() {
  const calls: Array<{
    url: string;
    signal: AbortSignal;
    resolve: (response: Response) => void;
    reject: (error: unknown) => void;
  }> = [];
  const fetchMock = vi.fn(
    (url: string, init: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        const signal = init.signal as AbortSignal;
        signal.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        );
        calls.push({ url, signal, resolve, reject });
      }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return { calls, fetchMock };
}

function box(): HTMLInputElement {
  return screen.getByRole('combobox', { name: 'Tra từ' });
}

function listbox(): HTMLElement {
  return screen.getByRole('listbox', { hidden: true });
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function typeAndSettle(value: string) {
  fireEvent.change(box(), { target: { value } });
  await act(async () => {
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
  });
}

async function answer(
  call: { resolve: (response: Response) => void },
  items: DictionarySearchItem[],
) {
  call.resolve(Response.json({ success: true, data: items }));
  await flush();
}

function words() {
  return screen
    .getAllByRole('option')
    .filter((option) => option.classList.contains('w-suggest__word'));
}

beforeEach(() => {
  vi.useFakeTimers();
  push.mockReset();
  vi.mocked(useRouter).mockReturnValue({ push } as never);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('LearnerTopbarSearch (Q563)', () => {
  it('is a closed APG combobox that keeps the GET form to Tra từ (Q85)', () => {
    render(<LearnerTopbarSearch />);
    const input = box();
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(input).toHaveAttribute('aria-autocomplete', 'list');
    expect(input).toHaveAttribute('aria-controls', listbox().id);
    expect(input).not.toHaveAttribute('aria-activedescendant');
    expect(input).toHaveAttribute('name', 'q');
    expect(listbox()).not.toBeVisible();
    expect(screen.getByRole('search')).toHaveAttribute(
      'action',
      '/learn/dictionary',
    );
  });

  it('fetches only after the debounce, through the BFF', async () => {
    const { calls, fetchMock } = deferredFetch();
    render(<LearnerTopbarSearch />);
    fireEvent.change(box(), { target: { value: 'hanyu' } });
    await act(async () => {
      vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS - 1);
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole('option', { name: 'Đang tìm…' })).toBeVisible();
    expect(box()).toHaveAttribute('aria-expanded', 'true');
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(calls[0]?.url).toBe('/api/learner/dictionary?q=hanyu');
  });

  it('shows at most 6 words with hanzi, tone-marked pinyin and one meaning, then "see all"', async () => {
    const { calls } = deferredFetch();
    render(<LearnerTopbarSearch />);
    await typeAndSettle('hanyu');
    await answer(calls[0]!, WORDS);
    const options = words();
    expect(options).toHaveLength(6);
    expect(options[0]).toHaveTextContent('汉语');
    expect(options[0]).toHaveTextContent('hànyǔ');
    expect(options[0]).toHaveTextContent('tiếng Hán');
    expect(options[3]).toHaveTextContent('Chưa có nghĩa tiếng Việt');
    expect(
      screen.getByRole('option', { name: 'Xem tất cả kết quả cho "hanyu"' }),
    ).toBeVisible();
    expect(screen.getByText('6 gợi ý')).toHaveAttribute('aria-live', 'polite');
  });

  it('moves with ↑/↓ via aria-activedescendant and Enter opens the word', async () => {
    const { calls } = deferredFetch();
    render(<LearnerTopbarSearch />);
    await typeAndSettle('hanyu');
    await answer(calls[0]!, WORDS.slice(0, 3));
    const input = box();
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    const second = words()[1]!;
    expect(input).toHaveAttribute('aria-activedescendant', second.id);
    expect(second).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(input).toHaveAttribute('aria-activedescendant', words()[0]!.id);
    const enter = fireEvent.keyDown(input, { key: 'Enter' });
    expect(enter).toBe(false);
    expect(push).toHaveBeenCalledWith('/learn/dictionary/1');
  });

  it('Enter with nothing chosen leaves the form to submit to Tra từ', async () => {
    const { calls } = deferredFetch();
    render(<LearnerTopbarSearch />);
    await typeAndSettle('hanyu');
    await answer(calls[0]!, WORDS.slice(0, 3));
    const enter = fireEvent.keyDown(box(), { key: 'Enter' });
    expect(enter).toBe(true);
    expect(push).not.toHaveBeenCalled();
  });

  it('opens "see all" on Tra từ with ?q=', async () => {
    const { calls } = deferredFetch();
    render(<LearnerTopbarSearch />);
    await typeAndSettle('hanyu');
    await answer(calls[0]!, WORDS.slice(0, 2));
    fireEvent.click(
      screen.getByRole('option', { name: 'Xem tất cả kết quả cho "hanyu"' }),
    );
    expect(push).toHaveBeenCalledWith('/learn/dictionary?q=hanyu');
  });

  it('Esc closes the list, a second Esc clears the box; Tab closes', async () => {
    const { calls } = deferredFetch();
    render(<LearnerTopbarSearch />);
    await typeAndSettle('hanyu');
    await answer(calls[0]!, WORDS.slice(0, 2));
    fireEvent.keyDown(box(), { key: 'Escape' });
    expect(box()).toHaveAttribute('aria-expanded', 'false');
    expect(box()).toHaveValue('hanyu');
    fireEvent.keyDown(box(), { key: 'Escape' });
    expect(box()).toHaveValue('');

    await typeAndSettle('hanyu');
    await answer(calls[1]!, WORDS.slice(0, 2));
    expect(box()).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(box(), { key: 'Tab' });
    expect(box()).toHaveAttribute('aria-expanded', 'false');
  });

  it('click on a suggestion opens the word; leaving the box closes the list', async () => {
    const { calls } = deferredFetch();
    render(<LearnerTopbarSearch />);
    await typeAndSettle('hanyu');
    await answer(calls[0]!, WORDS.slice(0, 3));
    const third = words()[2]!;
    // mousedown keeps the focus in the box, so blur does not close first.
    expect(fireEvent.mouseDown(third)).toBe(false);
    fireEvent.click(third);
    expect(push).toHaveBeenCalledWith('/learn/dictionary/3');

    fireEvent.blur(box());
    expect(box()).toHaveAttribute('aria-expanded', 'false');
  });

  it('leaving the box drops a pending search, so the list stays closed', async () => {
    const { calls } = deferredFetch();
    render(<LearnerTopbarSearch />);
    await typeAndSettle('hanyu');
    fireEvent.blur(box());
    expect(calls[0]!.signal.aborted).toBe(true);
    await flush();
    expect(box()).toHaveAttribute('aria-expanded', 'false');
  });

  it('says so when nothing matches', async () => {
    const { calls } = deferredFetch();
    render(<LearnerTopbarSearch />);
    await typeAndSettle('zzz');
    await answer(calls[0]!, []);
    expect(
      screen.getByRole('option', { name: 'Không tìm thấy từ phù hợp' }),
    ).toBeVisible();
    expect(words()).toHaveLength(0);
  });

  it.each([
    ['an error', () => new Response(null, { status: 500 })],
    [
      '401 (no redirect from the top bar)',
      () => new Response(null, { status: 401 }),
    ],
  ])(
    'closes quietly on %s; Enter still goes to Tra từ',
    async (_, response) => {
      const { calls } = deferredFetch();
      render(<LearnerTopbarSearch />);
      await typeAndSettle('hanyu');
      calls[0]!.resolve(response());
      await flush();
      expect(box()).toHaveAttribute('aria-expanded', 'false');
      expect(fireEvent.keyDown(box(), { key: 'Enter' })).toBe(true);
      expect(push).not.toHaveBeenCalled();
    },
  );

  it('closes quietly when the network fails', async () => {
    const { calls } = deferredFetch();
    render(<LearnerTopbarSearch />);
    await typeAndSettle('hanyu');
    calls[0]!.reject(new TypeError('offline'));
    await flush();
    expect(box()).toHaveAttribute('aria-expanded', 'false');
  });

  it('aborts the previous request and ignores its late answer', async () => {
    const { calls } = deferredFetch();
    render(<LearnerTopbarSearch />);
    await typeAndSettle('han');
    await typeAndSettle('hanyu');
    expect(calls).toHaveLength(2);
    expect(calls[0]!.signal.aborted).toBe(true);
    await answer(calls[1]!, WORDS.slice(0, 1));
    expect(words()).toHaveLength(1);
  });
});
