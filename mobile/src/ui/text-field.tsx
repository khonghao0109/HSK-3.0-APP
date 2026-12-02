import { forwardRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';

import { color, fontSize, MIN_TOUCH, semantic } from '../theme/tokens';

type Props = TextInputProps & { label: string; invalid?: boolean; secure?: boolean };

/**
 * `.field` + `.input-wrap` of the mockup.
 * shortcut: the leading mail/lock icons and the eye icon need an SVG/icon package that is
 * not on the M7.7a dependency list; the toggle shows "Hiện"/"Ẩn" text until TL decides.
 */
export const TextField = forwardRef<TextInputInstance, Props>(function TextField(
  { label, invalid, secure, style, ...rest },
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
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityLabelledBy={`${label}-label`}
          placeholderTextColor={semantic.textSubtle}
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
            focused && styles.inputFocused,
            invalid && styles.inputInvalid,
            style,
          ]}
          {...rest}
        />
        {secure ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            accessibilityState={{ selected: revealed }}
            onPress={() => setRevealed((value) => !value)}
            style={styles.toggle}
            hitSlop={4}
          >
            <Text style={styles.toggleText}>{revealed ? 'Ẩn' : 'Hiện'}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  field: { gap: 13 },
  label: { fontSize: fontSize.base, lineHeight: 22, fontWeight: '600', color: semantic.textStrong },
  wrap: { justifyContent: 'center' },
  input: {
    minHeight: 50,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceCard,
    color: semantic.textStrong,
    fontSize: fontSize.base,
    paddingHorizontal: 16,
  },
  inputWithToggle: { paddingRight: 64 },
  inputFocused: { borderColor: color.jade600, borderWidth: 3 },
  inputInvalid: { borderColor: color.red600 },
  toggle: {
    position: 'absolute',
    right: 3,
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleText: { color: color.stone700, fontSize: fontSize.md, fontWeight: '600' },
});
