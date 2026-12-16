/** The one hook that reads "reduce motion" of the phone (Q423, MB-33). */
import { act, renderHook } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { useReducedMotion } from '../ui/use-reduced-motion';

type Listener = (reduced: boolean) => void;
let listeners: Listener[];
beforeEach(() => {
  listeners = [];
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation((_name: string, listener: unknown) => {
    const mine = listener as Listener;
    listeners.push(mine);
    return { remove: () => void (listeners = listeners.filter((one) => one !== mine)) } as ReturnType<typeof AccessibilityInfo.addEventListener>;
  });
});
afterEach(() => jest.restoreAllMocks());
const phoneSays = (reduced: boolean) => jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reduced);
const change = (reduced: boolean) => act(async () => listeners.forEach((listener) => listener(reduced)));

describe('useReducedMotion', () => {
  it.each([true, false])('gives what the phone answers: %s', async (answer) => {
    phoneSays(answer);
    const { result } = await renderHook(() => useReducedMotion());
    await act(async () => undefined);
    expect(result.current).toBe(answer);
  });

  it('follows the setting while mounted, and knows it at once on the next mount', async () => {
    phoneSays(false);
    const first = await renderHook(() => useReducedMotion());
    await act(async () => undefined);
    expect(AccessibilityInfo.addEventListener).toHaveBeenCalledWith('reduceMotionChanged', expect.any(Function));
    await change(true);
    expect(first.result.current).toBe(true);
    // A toast or a verdict mounts later: it must not move for a frame before the phone has answered again.
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockReturnValue(new Promise(() => undefined));
    const next = await renderHook(() => useReducedMotion());
    expect(next.result.current).toBe(true);
  });

  it('stops listening when it leaves', async () => {
    phoneSays(false);
    const { unmount } = await renderHook(() => useReducedMotion());
    expect(listeners).toHaveLength(1);
    await unmount();
    expect(listeners).toHaveLength(0);
  });
});
