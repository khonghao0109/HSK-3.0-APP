import { useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * Reads a status out on both platforms. VoiceOver ignores live regions, and TalkBack 17 read nothing
 * from them on the emulator (M-P6), so a status announced here has no live region of its own.
 */
export function useAnnounce(text: string | null) {
  useEffect(() => {
    if (text) AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
}
