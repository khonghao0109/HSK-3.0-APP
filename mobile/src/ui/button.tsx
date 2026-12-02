import { Pressable, StyleSheet, Text, type PressableProps } from 'react-native';

import { color, fontSize, MIN_TOUCH, semantic } from '../theme/tokens';

type Variant = 'primary' | 'outline-navy' | 'social';

export function Button({
  label,
  variant = 'primary',
  disabled,
  trailing,
  ...rest
}: PressableProps & { label: string; variant?: Variant; trailing?: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      style={({ pressed }) => [
        styles.base,
        styles[variant],
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
      {...rest}
    >
      <Text style={[styles.label, variant !== 'primary' && styles.labelDark]}>{label}</Text>
      {trailing ? (
        <Text style={styles.trailing} importantForAccessibility="no" accessibilityElementsHidden>
          {trailing}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 50,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  primary: { backgroundColor: semantic.actionPrimary },
  'outline-navy': { backgroundColor: 'transparent', borderColor: color.navy900, borderWidth: 1.5 },
  social: { backgroundColor: semantic.surfaceCard, borderColor: semantic.borderDefault },
  disabled: { opacity: 0.5 },
  pressed: { transform: [{ translateY: 1 }] },
  label: {
    color: '#ffffff',
    fontSize: fontSize.lg,
    fontWeight: '600',
    textAlign: 'center',
  },
  labelDark: { color: color.navy900, fontSize: fontSize.base, fontWeight: '500' },
  trailing: {
    position: 'absolute',
    right: 20,
    color: '#ffffff',
    fontSize: 26,
    fontWeight: '600',
  },
});

export const touchTarget = { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH } as const;
