import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, font, fontSize } from '../theme/tokens';

// Tab row height; the tab bar adds the device bottom inset below it (ui/tab-bar.tsx).
const TAB_ROW = 56;

/**
 * Short announcement (2.4 s), 1rem above the tab bar like the mockup's `.toast-region`;
 * `tabbed: false` on a screen without one.
 */
export function useToast({ tabbed = true }: { tabbed?: boolean } = {}) {
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const show = useCallback((text: string) => {
    if (timer.current) clearTimeout(timer.current);
    setMessage(text);
    timer.current = setTimeout(() => setMessage(null), 2400);
  }, []);
  const toast = message ? (
    <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.toast, { bottom: (tabbed ? TAB_ROW : 0) + insets.bottom + 16 }]}>
      {message}
    </Text>
  ) : null;
  return { show, toast };
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 90,
    paddingVertical: 12.8,
    paddingHorizontal: 16,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: color.navy900,
    color: '#ffffff',
    textAlign: 'center',
    fontFamily: font.sansMedium,
    fontSize: fontSize.md,
  },
});
