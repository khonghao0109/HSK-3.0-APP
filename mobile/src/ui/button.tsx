import type { ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { color, font, fontSize, MIN_TOUCH, semantic } from '../theme/tokens';
import { Icon, type IconName } from './icon';

type Variant = 'primary' | 'outline-navy' | 'social';

export function Button({
  label,
  variant = 'primary',
  disabled,
  trailing,
  leading,
  style,
  labelStyle,
  trailingInset,
  ...rest
}: Omit<PressableProps, 'style'> & {
  label: string;
  variant?: Variant;
  trailing?: IconName;
  leading?: ReactNode;
  /** Screen-specific size (min height, radius) from its mockup; merged over the base. */
  style?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
  /** Distance of the trailing icon from the right edge (default 20). */
  trailingInset?: number;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      style={({ pressed }) => [
        styles.base,
        styles[variant],
        style,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
      {...rest}
    >
      {leading ? <View style={styles.leading}>{leading}</View> : null}
      <Text style={[styles.label, variant !== 'primary' && styles.labelDark, labelStyle]}>{label}</Text>
      {trailing ? (
        <View testID="button-trailing" style={[styles.trailing, trailingInset !== undefined && { right: trailingInset }]}>
          <Icon name={trailing} size={25.6} strokeWidth={2.4} color="#ffffff" />
        </View>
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
    fontFamily: font.sansSemiBold,
    textAlign: 'center',
  },
  labelDark: { color: color.navy900, fontSize: fontSize.base, fontFamily: font.sansMedium },
  leading: { position: 'absolute', left: 20 },
  trailing: { position: 'absolute', right: 20 },
});

export const touchTarget = { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH } as const;
