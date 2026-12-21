/** Q430: the short celebration of a finished lesson or unit (web `done-medal`, `done-burst`): 850 ms, once. */
import { useState, type ReactNode } from 'react';
import { Animated, View } from 'react-native';

import { makeStyles, useTheme } from '../theme/theme';
import { motion } from '../theme/tokens';
import { between, useEntrance } from './use-motion';
import { useReducedMotion } from './use-reduced-motion';

/** Where the twelve dots fly to, sideways so that they never cross a line of text (learner.css `--burst-x/y`). */
const DOTS: [number, number][] = [
  [176, 16], [148, 24], [124, 12], [100, 20], [76, 10], [52, 18],
  [-176, 18], [-148, 10], [-124, 22], [-100, 12], [-76, 20], [-52, 14],
];
/** One dot in cinnabar, as the web. */
const ACCENT = 6;

/** What the learner has earned, growing to its size. */
export function Medal({ children }: { children: ReactNode }) {
  const value = useEntrance({ duration: motion.slow });
  return <Animated.View style={{ opacity: value, transform: [{ scale: between(value, 0.85, 1) }] }}>{children}</Animated.View>;
}

/** No touch, no screen reader. The empty origin stays without dots (not yet, or reduced motion), so that nothing around it shifts. */
export function CelebrationDots({ play = true }: { play?: boolean }) {
  const styles = useStyles();
  const reduced = useReducedMotion();
  // Once: decided when the moment comes, and over for good if motion is turned off.
  const [flying, setFlying] = useState<boolean | null>(null);
  if (play && flying === null && reduced !== null) setFlying(!reduced);
  if (flying && reduced) setFlying(false);
  return (
    <View testID="celebration-dots" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.origin}>
      {flying ? <Dots /> : null}
    </View>
  );
}

function Dots() {
  const styles = useStyles();
  const { color } = useTheme();
  const ink = [color.jade500, color.jade600, color.jade700];
  const value = useEntrance({ duration: motion.dots, delay: motion.dotsDelay });
  const opacity = value.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 0] });
  return DOTS.map(([x, y], index) => (
    <Animated.View
      key={index}
      style={[
        styles.dot,
        { backgroundColor: index === ACCENT ? color.cinnabar600 : ink[index % ink.length] },
        { opacity, transform: [{ translateX: between(value, 0, x) }, { translateY: between(value, 0, y) }, { scale: between(value, 0.5, 1) }] },
      ]}
    />
  ));
}

const useStyles = makeStyles(() => ({
  origin: { alignSelf: 'center', width: 0, height: 0, overflow: 'visible' },
  dot: { position: 'absolute', left: -4, top: -4, width: 8, height: 8, borderRadius: 4 },
}));
