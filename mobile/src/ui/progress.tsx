import { StyleSheet, View } from 'react-native';

import { color } from '../theme/tokens';

/** `.progress` bar with progressbar semantics (0–100). */
export function ProgressBar({ label, value }: { label: string; value: number }) {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: value }}
      style={styles.track}
    >
      <View style={[styles.fill, { width: `${Math.min(100, Math.max(0, value))}%` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 8, borderRadius: 4, backgroundColor: color.sand300, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: color.jade600 },
});
