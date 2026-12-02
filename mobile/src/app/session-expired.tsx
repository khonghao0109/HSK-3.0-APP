import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { color, fontSize, radius, semantic, space } from '../theme/tokens';
import { Button } from '../ui/button';

/** "Hết phiên đăng nhập" of docs/ui_reference/mobile/state-session.html (dialog on a scrim). */
export default function SessionExpiredScreen() {
  return (
    <View style={styles.scrim}>
      <View
        accessibilityViewIsModal
        accessibilityRole="alert"
        accessibilityLabel="Phiên đăng nhập đã hết hạn"
        style={styles.modal}
      >
        <View style={styles.icon}>
          {/* shortcut: the clock icon needs an SVG package outside the M7.7a list. */}
          <Text style={styles.iconGlyph} importantForAccessibility="no">
            ⏱
          </Text>
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          Phiên đăng nhập đã hết hạn
        </Text>
        <Text style={styles.text}>Phiên đăng nhập đã hết hạn. Đăng nhập lại để tiếp tục.</Text>
        <View style={styles.actions}>
          <Button label="Đăng nhập lại" onPress={() => router.replace('/sign-in')} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: color.scrim,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space[6],
  },
  modal: {
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
    padding: space[6],
    borderRadius: radius.lg,
    backgroundColor: semantic.surfaceCard,
  },
  icon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: color.jade50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconGlyph: { fontSize: 26, color: color.jade700 },
  title: { marginTop: space[4], fontSize: fontSize.lg, fontWeight: '700', color: color.navy900, textAlign: 'center' },
  text: { marginTop: space[2], fontSize: fontSize.md, lineHeight: 22, color: semantic.textMuted, textAlign: 'center' },
  actions: { marginTop: space[5], alignSelf: 'stretch' },
});
