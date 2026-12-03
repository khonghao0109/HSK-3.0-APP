import { AccessibilityInfo, Platform } from 'react-native';

type Node = Parameters<typeof AccessibilityInfo.sendAccessibilityEvent>[0];

/**
 * TalkBack puts its focus back on the first control after a pressed one leaves the screen, and does so
 * after the commit: asked at once, it ended on "Thoát" (measured on the emulator, M7.7b Pha 2c).
 */
const ANDROID_SETTLE_MS = 600;

/**
 * The control that had the screen reader's focus is gone: it goes to `node` (web focus rules).
 * Returns the effect cleanup that drops a request still waiting.
 */
export function focusForScreenReader(node: Node | null | undefined): (() => void) | undefined {
  if (!node) return undefined;
  const send = () => AccessibilityInfo.sendAccessibilityEvent(node, 'focus');
  if (Platform.OS !== 'android') {
    send();
    return undefined;
  }
  const waiting = setTimeout(send, ANDROID_SETTLE_MS);
  return () => clearTimeout(waiting);
}
