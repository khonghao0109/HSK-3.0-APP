import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { makeStyles, useTheme } from '../theme/theme';
import { fontSize, radius, space, font } from '../theme/tokens';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';
import { Rise } from '../ui/rise';

/** "Hết phiên đăng nhập" of docs/ui_reference/mobile/state-session.html (dialog on a scrim). */
export default function SessionExpiredScreen() {
  const styles = useStyles();
  const { semantic } = useTheme();
  return (
    <View style={styles.scrim}>
      <Rise
        testID="session-dialog"
        accessibilityViewIsModal
        accessibilityRole="alert"
        accessibilityLabel="Phiên đăng nhập đã hết hạn"
        style={styles.modal}
      >
        <View style={styles.icon}>
          <Icon name="clock" size={28} color={semantic.textBrand} />
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          Phiên đăng nhập đã hết hạn
        </Text>
        <Text style={styles.text}>Phiên đăng nhập đã hết hạn. Đăng nhập lại để tiếp tục.</Text>
        <View style={styles.actions}>
          <Button label="Đăng nhập lại" onPress={() => router.replace('/sign-in')} />
        </View>
      </Rise>
    </View>
  );
}

const useStyles = makeStyles(({ color, semantic, elevation }) => ({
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
    ...elevation.e3,
  },
  icon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: semantic.surfaceFaint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { marginTop: space[4], fontSize: fontSize.lg, fontFamily: font.sansBold, color: semantic.textStrong, textAlign: 'center' },
  text: { marginTop: space[2], fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textMuted, textAlign: 'center' },
  actions: { marginTop: space[5], alignSelf: 'stretch' },
}));
