import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { color, font, fontSize, MIN_TOUCH } from '../theme/tokens';
import { Icon } from './icon';

/** `.m02-bar`: navy bar with back and centred title. */
export function AppBar({ title, backLabel, fallback }: { title: string; backLabel: string; fallback: string }) {
  return (
    <View style={styles.bar}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={backLabel}
        onPress={() => (router.canGoBack() ? router.back() : router.replace(fallback))}
        style={styles.btn}
      >
        <Icon name="arrow-left" size={22} strokeWidth={2} color="#ffffff" />
      </Pressable>
      <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.btn} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 6, backgroundColor: color.navy900 },
  btn: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontFamily: font.sansSemiBold, fontSize: fontSize.lg, color: '#ffffff' },
});
