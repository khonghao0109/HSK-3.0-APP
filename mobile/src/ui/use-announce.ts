import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/** Reads a status out on iOS; Android reads the live region that shows it. */
export function useAnnounce(text: string | null) {
  useEffect(() => {
    if (text && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
}
