/** The few movements of the app (Q423): transform and opacity only, native driver, none with "reduce motion". */
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, type EasingFunction } from 'react-native';

import { motion } from '../theme/tokens';
import { useReducedMotion } from './use-reduced-motion';

type Timing = { duration: number; easing?: EasingFunction; delay?: number };

const ARRIVED = new Animated.Value(1);

/** 0 → 1 once, when the component appears; 1 when nothing may move. */
export function useEntrance({ duration, easing = motion.ease, delay = 0 }: Timing): Animated.Value {
  const still = useReducedMotion() !== false;
  const [value] = useState(() => new Animated.Value(still ? 1 : 0));
  useEffect(() => {
    if (still) return;
    const animation = Animated.timing(value, { toValue: 1, duration, easing, delay, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [value, still, duration, easing, delay]);
  return still ? ARRIVED : value;
}

/**
 * Follows `target`: drawn there at first, then moving to each new one. null when nothing may move: draw `target`
 * itself then. `from`: where it was before this component appeared. Not `setValue`: on iOS a jump of a value already on screen lost to the render that asked for it.
 */
export function useFollow(target: number, { duration, easing = motion.ease, from = target }: Timing & { from?: number }): Animated.Value | null {
  const still = useReducedMotion() !== false;
  const [value] = useState(() => new Animated.Value(from));
  const at = useRef(from);
  useEffect(() => {
    if (at.current === target) return;
    at.current = target;
    // Nothing draws the value now; it only has to be right if the setting is turned off again.
    if (still) value.setValue(target);
    else Animated.timing(value, { toValue: target, duration, easing, useNativeDriver: true }).start();
  }, [value, still, target, duration, easing]);
  useEffect(() => () => value.stopAnimation(), [value]);
  return still ? null : value;
}

/** A short sideways shake each time `times` goes up (0: not yet). */
export function useShake(times: number, { distance, duration }: { distance: number; duration: number }): Animated.Value {
  const still = useReducedMotion() !== false;
  const [x] = useState(() => new Animated.Value(0));
  const played = useRef(0);
  useEffect(() => {
    // Turning "reduce motion" off later must not replay an old one.
    const old = played.current === times;
    played.current = times;
    if (old || times === 0 || still) return;
    const to = (toValue: number, part: number) => Animated.timing(x, { toValue, duration: duration * part, useNativeDriver: true });
    const animation = Animated.sequence([to(-distance, 0.25), to(distance, 0.5), to(0, 0.25)]);
    animation.start();
    return () => {
      animation.stop();
      x.setValue(0);
    };
  }, [x, still, times, distance, duration]);
  return x;
}

/** 0 → 1 → 0, over and over while the component is there (recording, loading); stays at 0 when nothing may move. */
export function usePulse(duration: number): Animated.Value {
  const still = useReducedMotion() !== false;
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (still) return;
    const to = (toValue: number) => Animated.timing(pulse, { toValue, duration, easing: Easing.inOut(Easing.ease), useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([to(1), to(0)]));
    loop.start();
    return () => {
      loop.stop();
      pulse.setValue(0);
    };
  }, [pulse, still, duration]);
  return pulse;
}

/** `between(value, a, b)`: 0 → a, 1 → b. */
export const between = (value: Animated.Value, from: number, to: number) => value.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
