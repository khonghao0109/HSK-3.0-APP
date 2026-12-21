import { Animated, View } from 'react-native';

import { makeStyles } from '../theme/theme';
import { motion } from '../theme/tokens';
import { useFollow } from './use-motion';

/** `.progress` bar with progressbar semantics (0 to `max`, 100 unless told). */
export function ProgressBar({ label, value, max = 100, text }: { label: string; value: number; max?: number; text?: string }) {
  const styles = useStyles();
  const ratio = Math.min(1, Math.max(0, value / max));
  const moving = useFollow(ratio, { duration: motion.slow });
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max, now: value, text }}
      style={styles.track}
    >
      <Animated.View testID="progress-fill" style={[styles.fill, { transform: [{ scaleX: moving ?? ratio }] }]} />
    </View>
  );
}

const useStyles = makeStyles(({ color, semantic }) => ({
  track: { height: 8, borderRadius: 4, backgroundColor: semantic.borderDefault, overflow: 'hidden' },
  // 3.3:1 on the track (jade600: 2.5:1).
  fill: { width: '100%', transformOrigin: 'left', height: 8, borderRadius: 4, backgroundColor: color.jade700 },
}));
