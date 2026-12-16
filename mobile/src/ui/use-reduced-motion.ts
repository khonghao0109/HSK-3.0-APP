import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** The last answer of the phone, as long as someone listens: the root layout always does, so a toast that mounts later knows it at once. */
let known: boolean | null = null;
let listeners = 0;

/** null until the OS has answered, so that nothing moves before it is known. */
export function useReducedMotion() {
  const [reduced, setReduced] = useState(known);
  useEffect(() => {
    let live = true;
    listeners += 1;
    const learn = (value: boolean) => {
      if (!live) return;
      known = value;
      setReduced(value);
    };
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then(learn);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', learn);
    return () => {
      live = false;
      subscription.remove();
      listeners -= 1;
      if (listeners === 0) known = null;
    };
  }, []);
  return reduced;
}
