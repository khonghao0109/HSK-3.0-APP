import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, font, fontSize, motion } from '../theme/tokens';
import { between, useEntrance } from './use-motion';

// Tab row height; the tab bar adds the device bottom inset below it (ui/tab-bar.tsx).
const TAB_ROW = 56;

/** The announcement itself, rising in (web `toast-in`). */
export function ToastText({ style, children }: { style: StyleProp<TextStyle>; children: string }) {
  const value = useEntrance({ duration: motion.base });
  return (
    <Animated.Text
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[style, { opacity: value, transform: [{ translateY: between(value, motion.rise, 0) }] }]}
    >
      {children}
    </Animated.Text>
  );
}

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
    <ToastText style={[styles.toast, { bottom: (tabbed ? TAB_ROW : 0) + insets.bottom + 16 }]}>{message}</ToastText>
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
