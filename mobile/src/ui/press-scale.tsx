import { useEffect, useRef, useState, type ComponentRef, type Ref } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, type PressableProps, type StyleProp, type View, type ViewStyle } from 'react-native';

import { motion } from '../theme/tokens';
import { useFollow } from './use-motion';

/** How long after a press a change of `checked` still counts as its result. */
const PRESS_WINDOW = 1000;

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * A Pressable that shrinks a little while held down; with "reduce motion" it dims instead.
 * TalkBack says nothing when a double tap flips `checked` (RN sends only a click event, which it mutes),
 * so on Android a press that changes it is announced; a radio only when it becomes picked, and not when
 * the same press locks the choice, since the verdict that follows speaks for itself.
 */
export function PressScale({ style, onPressIn, onPressOut, onPress, ...rest }: Omit<PressableProps, 'style'> & { ref?: Ref<ComponentRef<typeof View>>; style?: StyleProp<ViewStyle> }) {
  const [held, setHeld] = useState(false);
  const scale = useFollow(held ? 0.97 : 1, { duration: motion.fast });
  // When the last press happened: a change of `checked` long after it came from code, not from the press.
  const pressedAt = useRef(0);
  const checked = rest.accessibilityState?.checked;
  const locked = rest.accessibilityState?.disabled;
  const radio = rest.accessibilityRole === 'radio';
  useEffect(() => {
    const fromPress = Date.now() - pressedAt.current < PRESS_WINDOW;
    pressedAt.current = 0;
    if (!fromPress) return;
    if (Platform.OS !== 'android' || locked || typeof checked !== 'boolean' || (radio && !checked)) return;
    AccessibilityInfo.announceForAccessibility(checked ? 'Đã chọn' : 'Đã bỏ chọn');
  }, [checked, locked, radio]);
  return (
    <AnimatedPressable
      {...rest}
      onPress={(event) => {
        pressedAt.current = Date.now();
        onPress?.(event);
      }}
      onPressIn={(event) => {
        setHeld(true);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setHeld(false);
        onPressOut?.(event);
      }}
      style={[style, scale ? { transform: [{ scale }] } : held && { opacity: 0.85 }]}
    />
  );
}
