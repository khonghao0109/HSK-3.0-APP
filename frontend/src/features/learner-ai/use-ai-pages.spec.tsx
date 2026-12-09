import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { useAiPages } from './use-ai-pages';

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));

const read = (body: unknown) =>
  (body as { data: { items: { id: number }[]; nextCursor: number | null } })
    .data;

it('asks for a further page once when more() is called twice in one go', async () => {
  const fetchMock = vi.fn<typeof fetch>(async () =>
    Response.json({ data: { items: [{ id: 1 }], nextCursor: 7 } }),
  );
  vi.stubGlobal('fetch', fetchMock);
  const { result } = renderHook(() => useAiPages('/x?limit=20', read));
  await waitFor(() => expect(result.current.state.phase).toBe('ready'));
  await act(async () => {
    void result.current.more();
    void result.current.more();
  });
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
    '/x?limit=20',
    '/x?limit=20&cursor=7',
  ]);
});
