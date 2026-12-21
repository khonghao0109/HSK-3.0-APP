import { router } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Animated, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { makeStyles, useTheme } from '../theme/theme';
import { font, LEARNER_MAX_WIDTH, MIN_TOUCH, motion } from '../theme/tokens';
import { Icon, type IconName } from './icon';
import { useFollow } from './use-motion';

export type TabKey = 'home' | 'learn' | 'dictionary' | 'review' | 'profile';

// Module 02 tab set (PO 01/10/2026), same order and icons as the web learner shell.
const TABS: { key: TabKey; label: string; href: string; icon: IconName; active: IconName }[] = [
  { key: 'home', label: 'Trang chủ', href: '/home', icon: 'home', active: 'home-fill' },
  { key: 'learn', label: 'Học', href: '/learn', icon: 'book-open', active: 'book-open-fill' },
  { key: 'dictionary', label: 'Tra từ', href: '/dictionary', icon: 'search', active: 'search' },
  { key: 'review', label: 'Ôn tập', href: '/review', icon: 'layers', active: 'layers' },
  { key: 'profile', label: 'Hồ sơ', href: '/profile', icon: 'user', active: 'user' },
];

/** The tab a press has just left. The press replaces the screen, so it is the bar of the next screen that slides from it. */
let pressed: { from: number; to: string } | null = null;
const listeners = new Set<() => void>();
function setPressed(value: typeof pressed) {
  pressed = value;
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The route of a tab just pressed, until the mark has arrived: the root stack shows that one without a transition. */
export const usePressedTab = () => useSyncExternalStore(subscribe, () => pressed?.to ?? null);

/** `.tabbar` of the learner mockups, with the web's mark of the current tab (`--lp-ind`): a short bar and a tint. */
export function TabBar({ current }: { current: TabKey }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const styles = useStyles();
  const { color, semantic } = useTheme();
  const tabWidth = Math.min(width, LEARNER_MAX_WIDTH) / TABS.length;
  const index = TABS.findIndex((tab) => tab.key === current);
  const [arrival] = useState(pressed);
  useEffect(() => {
    if (!arrival) return;
    // Unless another tab was pressed meanwhile.
    const settle = () => {
      if (pressed === arrival) setPressed(null);
    };
    const timer = setTimeout(settle, motion.slow);
    return () => {
      clearTimeout(timer);
      settle();
    };
  }, [arrival]);
  const x = useFollow(index * tabWidth, { duration: motion.slow, from: (arrival?.from ?? index) * tabWidth });
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom }]} accessibilityRole="tablist" accessibilityLabel="Điều hướng chính">
      <View style={styles.row}>
        <Animated.View testID="tab-mark" pointerEvents="none" style={[styles.mark, { width: tabWidth, transform: [{ translateX: x ?? index * tabWidth }] }]}>
          <View style={styles.line} />
          <View style={styles.tint} />
        </Animated.View>
        {TABS.map((tab) => {
          const on = tab.key === current;
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="tab"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected: on }}
              onPress={() => {
                if (on) return;
                setPressed({ from: index, to: tab.href.slice(1) });
                router.replace(tab.href);
              }}
              style={styles.tab}
            >
              <Icon name={on ? tab.active : tab.icon} size={22.4} color={on ? color.jade700 : semantic.textMuted} />
              {/* One line: at the largest text sizes the label wrapped and was cut (MB-08). */}
              <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.label, on && styles.labelOn]}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  bar: { backgroundColor: semantic.surfaceCard, borderTopWidth: 1, borderTopColor: semantic.borderDefault },
  row: { flexDirection: 'row', width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center' },
  tab: { flex: 1, minHeight: Math.max(56, MIN_TOUCH), alignItems: 'center', justifyContent: 'center', gap: 2 },
  label: { fontFamily: font.sansMedium, fontSize: 11, color: semantic.textMuted },
  labelOn: { fontFamily: font.sansBold, color: semantic.textBrand },
  mark: { position: 'absolute', top: 0, left: 0, alignItems: 'center' },
  line: { width: 24, height: 3, borderRadius: 2, backgroundColor: semantic.textBrand },
  // Behind the icon, above the label.
  tint: { width: 56, height: 26, marginTop: 4, borderRadius: 13, backgroundColor: semantic.surfaceFaint },
}));
