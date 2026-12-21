import { forwardRef, useState } from 'react';
import { Animated, Pressable, Text, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';

import { makeStyles, useTheme } from '../theme/theme';
import { CONTROL_HEIGHT, font, fontSize, MIN_TOUCH, motion, radius } from '../theme/tokens';
import { Icon, type IconName } from './icon';
import { useEntrance } from './use-motion';

type Props = TextInputProps & { label: string; icon: IconName; invalid?: boolean; secure?: boolean };

/** Around a field that has the focus. Drawn over it, so focus does not move its text (MB-19); its parent is as large as the field. */
export function FocusHalo({ label, invalid, corner = radius.md }: { label: string; invalid?: boolean; corner?: number }) {
  const styles = useStyles();
  const shown = useEntrance({ duration: motion.fast });
  return (
    <Animated.View testID={`${label}-focus`} pointerEvents="none" style={[styles.halo, invalid && styles.haloInvalid, { borderRadius: corner + 3, opacity: shown }]}>
      <View testID={`${label}-focus-ring`} style={[styles.ring, invalid && styles.inputInvalid, { borderRadius: corner }]} />
    </Animated.View>
  );
}

/** `.field` + `.input-wrap` of the mockup (leading icon, eye toggle for passwords). */
export const TextField = forwardRef<TextInputInstance, Props>(function TextField(
  { label, icon, invalid, secure, style, ...rest },
  ref,
) {
  const styles = useStyles();
  const { semantic } = useTheme();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label} nativeID={`${label}-label`}>
        {label}
      </Text>
      <View style={styles.wrap}>
        <View style={styles.lead} pointerEvents="none">
          <Icon name={icon} size={25.6} strokeWidth={1.6} color={semantic.textMuted} />
        </View>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityLabelledBy={`${label}-label`}
          placeholderTextColor={semantic.textPlaceholder}
          secureTextEntry={secure && !revealed}
          autoCapitalize="none"
          autoCorrect={false}
          onFocus={(event) => {
            setFocused(true);
            rest.onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            rest.onBlur?.(event);
          }}
          style={[
            styles.input,
            secure && styles.inputWithToggle,
            invalid && styles.inputInvalid,
            style,
          ]}
          {...rest}
        />
        {focused ? <FocusHalo label={label} invalid={invalid} /> : null}
        {secure ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            accessibilityState={{ selected: revealed }}
            onPress={() => setRevealed((value) => !value)}
            style={styles.toggle}
            hitSlop={4}
          >
            <Icon name={revealed ? 'eye-off' : 'eye'} size={20} color={semantic.textMuted} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
});

const useStyles = makeStyles(({ color, semantic }) => ({
  field: { gap: 13 },
  label: { fontSize: fontSize.base, lineHeight: 22, fontFamily: font.sansSemiBold, color: semantic.textStrong },
  wrap: { justifyContent: 'center' },
  input: {
    minHeight: CONTROL_HEIGHT,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: semantic.borderControl,
    backgroundColor: semantic.surfaceCard,
    color: semantic.textStrong,
    fontFamily: font.sans,
    fontSize: fontSize.base,
    paddingLeft: 56,
    paddingRight: 16,
  },
  lead: { position: 'absolute', left: 16, zIndex: 1 },
  inputWithToggle: { paddingRight: 52 },
  halo: { position: 'absolute', top: -3, right: -3, bottom: -3, left: -3, borderWidth: 3, borderColor: color.jade200 },
  haloInvalid: { borderColor: color.alertErrorBorder },
  // Q12: 3 of jade-700, as the web; the pale halo around it adds no contrast.
  ring: { flex: 1, borderWidth: 3, borderColor: semantic.focus },
  inputInvalid: { borderColor: color.red600 },
  toggle: {
    position: 'absolute',
    right: 3,
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
