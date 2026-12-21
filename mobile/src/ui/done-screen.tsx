/** The shell and buttons of unit-complete.html and lesson-complete.html. */
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { ScrollView, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { makeStyles, useTheme } from '../theme/theme';
import { font, space } from '../theme/tokens';
import { Icon, type IconName } from './icon';
import { PressScale } from './press-scale';

export function DoneScreen({ children }: { children: ReactNode }) {
  // Scrolls under the safe areas too.
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      testID="done-screen"
      style={[styles.screen, { marginTop: -insets.top, marginBottom: -insets.bottom }]}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + space[5], paddingBottom: insets.bottom + space[5] }]}
    >
      <StatusBar style="auto" />
      {children}
    </ScrollView>
  );
}

export function DoneButton({
  label,
  light = false,
  leading,
  trailing,
  disabled = false,
  busy,
  grow,
  onPress,
}: {
  label: string;
  light?: boolean;
  leading?: IconName;
  trailing?: IconName;
  disabled?: boolean;
  busy?: boolean;
  /** Width share inside a button row (lesson-complete.html: 164.8 : 187.8). */
  grow?: number;
  onPress: () => void;
}) {
  const styles = useStyles();
  const { semantic } = useTheme();
  const ink = light ? semantic.textStrong : semantic.onAction;
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, light ? styles.light : styles.primary, grow !== undefined && { flex: grow }, disabled && styles.disabled]}
    >
      {leading ? <Icon name={leading} size={22} strokeWidth={2} color={ink} /> : null}
      <Text style={[styles.label, { color: ink }]}>{label}</Text>
      {trailing ? <Icon name={trailing} size={22} strokeWidth={2.2} color={ink} /> : null}
    </PressScale>
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  screen: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: space[3], gap: space[3] },
  button: { minHeight: 48, borderWidth: 1, borderColor: 'transparent', borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[3], paddingHorizontal: space[3] },
  light: { borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  primary: { backgroundColor: semantic.actionPrimary },
  disabled: { opacity: 0.5 },
  label: { fontFamily: font.sansMedium, fontSize: 16, textAlign: 'center', flexShrink: 1 },
}));
