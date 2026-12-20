import { useState, type ComponentRef, type Ref } from 'react';
import { Animated, Pressable, type PressableProps, type StyleProp, type View, type ViewStyle } from 'react-native';

import { motion } from '../theme/tokens';
import { useFollow } from './use-motion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** A Pressable that shrinks a little while held down; with "reduce motion" it dims instead. */
export function PressScale({ style, onPressIn, onPressOut, ...rest }: Omit<PressableProps, 'style'> & { ref?: Ref<ComponentRef<typeof View>>; style?: StyleProp<ViewStyle> }) {
  const [held, setHeld] = useState(false);
  const scale = useFollow(held ? 0.97 : 1, { duration: motion.fast });
  return (
    <AnimatedPressable
      {...rest}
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
