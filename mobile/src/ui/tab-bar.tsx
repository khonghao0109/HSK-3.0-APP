import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, font, LEARNER_MAX_WIDTH, MIN_TOUCH, semantic } from '../theme/tokens';
import { Icon, type IconName } from './icon';

export type TabKey = 'home' | 'learn' | 'dictionary' | 'review' | 'profile';

// Module 02 tab set (PO 01/10/2026), same order and icons as the web learner shell.
const TABS: { key: TabKey; label: string; href: string; icon: IconName; active: IconName }[] = [
  { key: 'home', label: 'Trang chủ', href: '/home', icon: 'home', active: 'home-fill' },
  { key: 'learn', label: 'Học', href: '/learn', icon: 'book-open', active: 'book-open-fill' },
  { key: 'dictionary', label: 'Tra từ', href: '/dictionary', icon: 'search', active: 'search' },
  { key: 'review', label: 'Ôn tập', href: '/review', icon: 'layers', active: 'layers' },
  { key: 'profile', label: 'Hồ sơ', href: '/profile', icon: 'user', active: 'user' },
];

/** `.tabbar` of the learner mockups. */
export function TabBar({ current }: { current: TabKey }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom }]} accessibilityRole="tablist" accessibilityLabel="Điều hướng chính">
      <View style={styles.row}>
        {TABS.map((tab) => {
          const on = tab.key === current;
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="tab"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected: on }}
              onPress={() => {
                if (!on) router.replace(tab.href);
              }}
              style={styles.tab}
            >
              <Icon name={on ? tab.active : tab.icon} size={22.4} color={on ? color.jade700 : color.stone600} />
              {/* One line: at the largest text sizes the label wrapped and was cut (MB-08). */}
              <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.label, on && styles.labelOn]}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: semantic.surfaceCard, borderTopWidth: 1, borderTopColor: semantic.borderDefault },
  row: { flexDirection: 'row', width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center' },
  tab: { flex: 1, minHeight: Math.max(56, MIN_TOUCH), alignItems: 'center', justifyContent: 'center', gap: 2 },
  label: { fontFamily: font.sansMedium, fontSize: 11, color: color.stone600 },
  labelOn: { fontFamily: font.sansBold, color: color.jade800 },
});
