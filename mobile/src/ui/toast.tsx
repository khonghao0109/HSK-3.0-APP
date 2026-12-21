import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Text, type StyleProp, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { makeStyles } from '../theme/theme';
import { font, fontSize, motion } from '../theme/tokens';
import { Rise } from './rise';
import { between, useEntrance } from './use-motion';

// Tab row height; the tab bar adds the device bottom inset below it (ui/tab-bar.tsx).
const TAB_ROW = 56;

/** The announcement as a line of the page itself (sign-in), rising in; whoever shows it reads it out. */
export function ToastText({ style, children }: { style: StyleProp<TextStyle>; children: string }) {
  const value = useEntrance({ duration: motion.base });
  return (
    <Animated.Text
      accessibilityRole="alert"
      style={[style, { opacity: value, transform: [{ translateY: between(value, motion.rise, 0) }] }]}
    >
      {children}
    </Animated.Text>
  );
}

/**
 * Short announcement (2.4 s), 1rem above the tab bar like the mockup's `.toast-region`;
 * `tabbed: false` on a screen without one. `show` reads the text out, each time (no live region: use-announce.ts),
 * so callers do not announce it again.
 */
export function useToast({ tabbed = true }: { tabbed?: boolean } = {}) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const show = useCallback((text: string) => {
    if (timer.current) clearTimeout(timer.current);
    setMessage(text);
    AccessibilityInfo.announceForAccessibility(text);
    timer.current = setTimeout(() => setMessage(null), 2400);
  }, []);
  const toast = message ? (
    <Rise
      accessible
      accessibilityRole="alert"
      style={[styles.toast, { bottom: (tabbed ? TAB_ROW : 0) + insets.bottom + 16 }]}
    >
      <Text style={styles.text}>{message}</Text>
    </Rise>
  ) : null;
  return { show, toast };
}

const useStyles = makeStyles(({ semantic, elevation }) => ({
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 90,
    paddingVertical: 12.8,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: semantic.borderStrong,
    backgroundColor: semantic.surfaceCard,
    ...elevation.e3,
  },
  text: { textAlign: 'center', fontFamily: font.sansMedium, fontSize: fontSize.md, color: semantic.textStrong },
}));
