import { cookies } from 'next/headers';
import { expect, it, vi } from 'vitest';

import { serverLandingTheme } from './server-landing-theme';

vi.mock('next/headers', () => ({ cookies: vi.fn() }));

it.each([
  ['dark', 'dark'],
  ['light', 'light'],
  ['x', null],
  [undefined, null],
])('reads hanlo_theme=%s as %s for the first paint', async (value, theme) => {
  const get = vi.fn(() => (value ? { name: 'hanlo_theme', value } : undefined));
  vi.mocked(cookies).mockResolvedValue({ get } as never);
  expect(await serverLandingTheme()).toBe(theme);
  expect(get).toHaveBeenCalledWith('hanlo_theme');
});
