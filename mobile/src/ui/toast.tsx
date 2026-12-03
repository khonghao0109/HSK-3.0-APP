import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { color, font, fontSize } from '../theme/tokens';

/** Short announcement (2.4 s) for buttons whose feature is not built yet. */
export function useToast() {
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
    <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.toast}>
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
    bottom: 16,
    padding: 12,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: color.navy900,
    color: '#ffffff',
    textAlign: 'center',
    fontFamily: font.sansMedium,
    fontSize: fontSize.sm,
  },
});
