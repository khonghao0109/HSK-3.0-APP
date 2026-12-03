import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { color, MIN_TOUCH, semantic } from '../theme/tokens';

/** One radio card (`.mc-option`, `.goal`, `.minute`): bordered, jade when selected. */
export function RadioCard({
  label,
  selected,
  disabled,
  onPress,
  children,
  style,
}: {
  label: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
  children: ReactNode;
  style?: object;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.card, selected && styles.on, disabled && styles.off, style]}
    >
      {children}
    </Pressable>
  );
}

export function Radio({ selected }: { selected: boolean }) {
  return (
    <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <View style={styles.radioDot} /> : null}</View>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: MIN_TOUCH,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceCard,
    padding: 14,
  },
  on: { borderColor: color.jade600, backgroundColor: color.jade50 },
  off: { opacity: 0.5 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: semantic.borderStrong, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: color.jade600 },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: color.jade600 },
});
