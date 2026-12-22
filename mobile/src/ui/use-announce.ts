import { useEffect, useRef } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * Reads a status out on both platforms. VoiceOver ignores live regions, and TalkBack 17 read nothing
 * from them on the emulator (M-P6), so a status announced here has no live region of its own.
 * `key`: a new value reads the same text out again, e.g. one per failure when a retry fails the same way.
 */
export function useAnnounce(text: string | null, key?: unknown) {
  useEffect(() => {
    if (text) AccessibilityInfo.announceForAccessibility(text);
  }, [text, key]);
}

/**
 * Like useAnnounce, but not on arrival: the first value is what the screen opens with and the reader finds it on
 * the page; only a later change (a filter, a page, the learner's answer) is read out.
 */
export function useAnnounceChange(text: string | null) {
  const first = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (first.current === undefined) {
      if (text !== null) first.current = text;
      return;
    }
    if (text && text !== first.current) {
      first.current = null;
      AccessibilityInfo.announceForAccessibility(text);
    }
  }, [text]);
}
