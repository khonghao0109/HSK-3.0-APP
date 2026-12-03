/** The navy shell and buttons of unit-complete.html and lesson-complete.html. */
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, font, semantic, space } from '../theme/tokens';
import { Icon, type IconName } from './icon';

export function DoneScreen({ children }: { children: ReactNode }) {
  // The navy fills the safe areas too (the mockups have no cream strips).
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={[styles.screen, { marginTop: -insets.top, marginBottom: -insets.bottom }]}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + space[5], paddingBottom: insets.bottom + space[5] }]}
    >
      <StatusBar style="light" />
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
  const ink = light ? semantic.textStrong : '#ffffff';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, light ? styles.light : styles.primary, grow !== undefined && { flex: grow }, disabled && styles.disabled, pressed && styles.pressed]}
    >
      {leading ? <Icon name={leading} size={22} strokeWidth={2} color={light ? color.navy900 : '#ffffff'} /> : null}
      <Text style={[styles.label, { color: ink }]}>{label}</Text>
      {trailing ? <Icon name={trailing} size={22} strokeWidth={2.2} color={ink} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.navy900 },
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: space[3], gap: space[3] },
  button: { minHeight: 48, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[3], paddingHorizontal: space[3] },
  light: { backgroundColor: color.paper },
  primary: { backgroundColor: color.jade800 },
  disabled: { opacity: 0.5 },
  pressed: { transform: [{ translateY: 1 }] },
  label: { fontFamily: font.sansMedium, fontSize: 16, textAlign: 'center', flexShrink: 1 },
});
