/** Moving the screen reader after a press (M7.7b Pha 2c: TalkBack measured on the emulator). */
import { AccessibilityInfo, Platform } from 'react-native';

import { focusForScreenReader } from '../ui/screen-reader-focus';

const send = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);
const node = {} as never;

beforeEach(() => {
  jest.useFakeTimers();
  send.mockClear();
});
afterEach(() => {
  jest.useRealTimers();
});
const android = () => jest.replaceProperty(Platform, 'OS', 'android');

describe('focusForScreenReader', () => {
  it('moves VoiceOver at once', () => {
    focusForScreenReader(node);
    expect(send).toHaveBeenCalledWith(node, 'focus');
  });

  // Sent with the commit, TalkBack then put its focus back on "Thoát": the request must come later.
  it('asks TalkBack only after it has settled on the new screen', () => {
    const replaced = android();
    focusForScreenReader(node);
    jest.advanceTimersByTime(599);
    expect(send).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(send).toHaveBeenCalledWith(node, 'focus');
    replaced.restore();
  });

  it('drops the request when the screen is gone first (effect cleanup)', () => {
    const replaced = android();
    const cleanup = focusForScreenReader(node);
    cleanup?.();
    jest.runAllTimers();
    expect(send).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
    replaced.restore();
  });

  it('does nothing without a node', () => {
    focusForScreenReader(null);
    jest.runAllTimers();
    expect(send).not.toHaveBeenCalled();
  });
});
