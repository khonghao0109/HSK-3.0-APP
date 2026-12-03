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
    <View style={[styles.radio, selected && styles.radioOn]} />
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: MIN_TOUCH,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceCard,
    padding: 14,
  },
  // `[aria-checked='true']` of .mc-option/.goal/.minute: 2px jade border on a near-white card.
  on: { borderWidth: 2, borderColor: color.jade600, backgroundColor: '#fbfefc' },
  off: { opacity: 0.5 },
  // `.mc-option__radio`: a 2px stone ring, a 6px jade-700 ring when picked.
  radio: { width: 22, height: 22, marginTop: 2, borderRadius: 11, borderWidth: 2, borderColor: color.stone600 },
  radioOn: { borderWidth: 6, borderColor: color.jade700 },
});
