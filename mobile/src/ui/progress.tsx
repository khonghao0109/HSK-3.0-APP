import { StyleSheet, View } from 'react-native';

import { color } from '../theme/tokens';

/** `.progress` bar with progressbar semantics (0 to `max`, 100 unless told). */
export function ProgressBar({ label, value, max = 100, text }: { label: string; value: number; max?: number; text?: string }) {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max, now: value, text }}
      style={styles.track}
    >
      <View style={[styles.fill, { width: `${Math.min(100, Math.max(0, (value / max) * 100))}%` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 8, borderRadius: 4, backgroundColor: color.sand300, overflow: 'hidden' },
  // 3.3:1 on the track (jade600: 2.5:1).
  fill: { height: 8, borderRadius: 4, backgroundColor: color.jade700 },
});
