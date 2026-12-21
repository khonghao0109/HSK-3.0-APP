import type { ComponentRef, ReactNode, Ref } from 'react';
import {
  ActivityIndicator,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { makeStyles, useTheme } from '../theme/theme';
import { CONTROL_HEIGHT, font, fontSize, MIN_TOUCH, radius } from '../theme/tokens';
import { Icon, type IconName } from './icon';
import { PressScale } from './press-scale';

type Variant = 'primary' | 'outline-navy' | 'outline' | 'social';
/** `lg`: the auth/onboarding call to action; `md`: the mockup's plain `.btn` (cards, lists). */
type Size = 'lg' | 'md';

export function Button({
  label,
  variant = 'primary',
  size = 'lg',
  disabled,
  busy,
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
  /** Its request is on the way: cannot be pressed, a spinner takes the leading place, and the words stay clear to read. */
  busy?: boolean;
  trailing?: IconName;
  leading?: ReactNode;
  /** Screen-specific size (min height, radius) from its mockup; merged over the base. */
  style?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
  /** Distance of the trailing icon from the right edge (default 20). */
  trailingInset?: number;
}) {
  const styles = useStyles();
  const { color, semantic } = useTheme();
  const ink = variant === 'primary' ? semantic.onAction : color.navy900;
  const lead = busy ? <ActivityIndicator testID="button-busy" color={ink} /> : leading;
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled || !!busy, ...(busy && { busy }) }}
      // Not `false`: a Pressable lays that over the state of a caller whose button says it is off and, pressed, says why.
      disabled={disabled || busy || undefined}
      style={[styles.base, styles[variant], size === 'md' && styles.md, style, disabled && !busy && styles.disabled]}
      {...rest}
    >
      {lead ? <View style={size === 'md' ? null : styles.leading}>{lead}</View> : null}
      <Text style={[styles.label, variant !== 'primary' && styles.labelDark, size === 'md' && styles.labelMd, size === 'lg' && (lead || trailing) ? styles.beside : null, labelStyle]}>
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
            color={ink}
          />
        </View>
      ) : null}
    </PressScale>
  );
}

const useStyles = makeStyles(({ color, semantic }) => ({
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
  label: {
    color: semantic.onAction,
    fontSize: fontSize.lg,
    fontFamily: font.sansSemiBold,
    textAlign: 'center',
  },
  labelMd: { fontSize: fontSize.md, fontFamily: font.sansSemiBold },
  labelDark: { color: color.navy900, fontSize: fontSize.base, fontFamily: font.sansMedium },
  // Beside the spinner, logo or icon that lies over the row, 25.6 wide; the same on both sides: the words stay centred.
  beside: { marginHorizontal: 34 },
  leading: { position: 'absolute', left: 20 },
  trailing: { position: 'absolute', right: 20 },
}));

export const touchTarget = { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH } as const;
