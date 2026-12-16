import { forwardRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';

import { color, CONTROL_HEIGHT, font, fontSize, MIN_TOUCH, radius, semantic } from '../theme/tokens';
import { Icon, type IconName } from './icon';

type Props = TextInputProps & { label: string; icon: IconName; invalid?: boolean; secure?: boolean };

/** `.field` + `.input-wrap` of the mockup (leading icon, eye toggle for passwords). */
export const TextField = forwardRef<TextInputInstance, Props>(function TextField(
  { label, icon, invalid, secure, style, ...rest },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label} nativeID={`${label}-label`}>
        {label}
      </Text>
      <View style={styles.wrap}>
        <View style={styles.lead} pointerEvents="none">
          <Icon name={icon} size={25.6} strokeWidth={1.6} color={color.stone700} />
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
        {/* Drawn over the field, so focus does not move its text (MB-19). */}
        {focused ? <View testID={`${label}-focus`} style={[styles.ring, invalid && styles.inputInvalid]} pointerEvents="none" /> : null}
        {secure ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            accessibilityState={{ selected: revealed }}
            onPress={() => setRevealed((value) => !value)}
            style={styles.toggle}
            hitSlop={4}
          >
            <Icon name={revealed ? 'eye-off' : 'eye'} size={20} color={color.stone700} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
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
  ring: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderWidth: 3, borderRadius: radius.md, borderColor: semantic.focus },
  inputInvalid: { borderColor: color.red600 },
  toggle: {
    position: 'absolute',
    right: 3,
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
