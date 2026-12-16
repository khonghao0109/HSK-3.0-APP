import type { ComponentRef, ReactNode, Ref } from 'react';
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

import { color, CONTROL_HEIGHT, font, fontSize, MIN_TOUCH, radius, semantic } from '../theme/tokens';
import { Icon, type IconName } from './icon';

type Variant = 'primary' | 'outline-navy' | 'outline' | 'social';
/** `lg`: the auth/onboarding call to action; `md`: the mockup's plain `.btn` (cards, lists). */
type Size = 'lg' | 'md';

export function Button({
  label,
  variant = 'primary',
  size = 'lg',
  disabled,
  trailing,
  leading,
  style,
  labelStyle,
  trailingInset,
  ...rest
}: Omit<PressableProps, 'style'> & {
  /** For screen-reader focus. */
  ref?: Ref<ComponentRef<typeof View>>;
  label: string;
  variant?: Variant;
  size?: Size;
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
        size === 'md' && styles.md,
        style,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
      {...rest}
    >
      {leading ? <View style={size === 'md' ? null : styles.leading}>{leading}</View> : null}
      <Text style={[styles.label, variant !== 'primary' && styles.labelDark, size === 'md' && styles.labelMd, labelStyle]}>
        {label}
      </Text>
      {trailing ? (
        <View
          testID="button-trailing"
          style={size === 'md' ? null : [styles.trailing, trailingInset !== undefined && { right: trailingInset }]}
        >
          <Icon
            name={trailing}
            size={size === 'md' ? 18 : 25.6}
            strokeWidth={size === 'md' ? 2 : 2.4}
            color={variant === 'primary' ? color.paper : color.navy900}
          />
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: CONTROL_HEIGHT,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  primary: { backgroundColor: semantic.actionPrimary },
  'outline-navy': { backgroundColor: 'transparent', borderColor: color.navy900, borderWidth: 1.5 },
  // `.btn--outline`: a white card button with the default border.
  outline: { backgroundColor: semantic.surfaceCard, borderColor: semantic.borderDefault },
  social: { backgroundColor: semantic.surfaceCard, borderColor: semantic.borderDefault },
  md: { minHeight: MIN_TOUCH, borderRadius: 12, flexDirection: 'row', gap: 8, paddingVertical: 0, paddingHorizontal: 14 },
  disabled: { opacity: 0.5 },
  pressed: { transform: [{ translateY: 1 }] },
  label: {
    color: color.paper,
    fontSize: fontSize.lg,
    fontFamily: font.sansSemiBold,
    textAlign: 'center',
  },
  labelMd: { fontSize: fontSize.md, fontFamily: font.sansSemiBold },
  labelDark: { color: color.navy900, fontSize: fontSize.base, fontFamily: font.sansMedium },
  leading: { position: 'absolute', left: 20 },
  trailing: { position: 'absolute', right: 20 },
});

export const touchTarget = { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH } as const;
