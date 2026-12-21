/** useAnnounce speaks on both platforms; useAnnounceChange leaves out what the screen opens with (review announce 2). */
import { renderHook } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { useAnnounce, useAnnounceChange } from '../ui/use-announce';

const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
afterEach(() => say.mockClear());

it('useAnnounce reads each new text', async () => {
  const { rerender } = await renderHook(({ text }: { text: string | null }) => useAnnounce(text), { initialProps: { text: null as string | null } });
  await rerender({ text: 'Đã lưu' });
  expect(say).toHaveBeenCalledWith('Đã lưu');
});

it('useAnnounceChange stays quiet while loading and on the first count, then reads a new one', async () => {
  const { rerender } = await renderHook(({ text }: { text: string | null }) => useAnnounceChange(text), { initialProps: { text: null as string | null } });
  await rerender({ text: '12 video' });
  expect(say).not.toHaveBeenCalled();
  await rerender({ text: '3 video' });
  expect(say).toHaveBeenLastCalledWith('3 video');
  await rerender({ text: '12 video' });
  expect(say).toHaveBeenLastCalledWith('12 video');
  expect(say).toHaveBeenCalledTimes(2);
});
