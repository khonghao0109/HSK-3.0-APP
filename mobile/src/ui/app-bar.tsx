import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Pressable, Text, View } from 'react-native';

import { makeStyles } from '../theme/theme';
import { font, fontSize, MIN_TOUCH } from '../theme/tokens';
import { Icon } from './icon';

/** `.m02-bar` on the canvas (Q551): back and a centred title; no back on a tab or a gate, whose title then has the whole width and may wrap. The screen colours the strip above it: `surfaceCanvas`. */
export function AppBar({ title, backLabel, fallback = '/' }: { title: string; backLabel?: string; fallback?: string }) {
  const styles = useStyles();
  return (
    <View style={styles.bar}>
      {/* Asked for here: a screen that stays mounted underneath may have light icons. */}
      <StatusBar style="auto" />
      {backLabel ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={backLabel}
          onPress={() => (router.canGoBack() ? router.back() : router.replace(fallback))}
          style={styles.btn}
        >
          <Icon name="arrow-left" size={22} strokeWidth={2} />
        </Pressable>
      ) : null}
      <Text accessibilityRole="header" style={styles.title} numberOfLines={backLabel ? 1 : undefined}>
        {title}
      </Text>
      {backLabel ? <View style={styles.btn} /> : null}
    </View>
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: semantic.borderDefault, backgroundColor: semantic.surfaceCanvas },
  btn: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontFamily: font.sansSemiBold, fontSize: fontSize.lg, color: semantic.textStrong },
}));
