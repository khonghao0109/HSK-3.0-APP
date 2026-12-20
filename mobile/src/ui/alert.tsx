import { StyleSheet, Text } from 'react-native';

import { color, font, fontSize, radius, space } from '../theme/tokens';
import { Rise } from './rise';

/** `.alert--error`; announced by screen readers when it appears. */
export function ErrorAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Rise accessible accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.alert}>
      <Text style={styles.text}>{message}</Text>
    </Rise>
  );
}

const styles = StyleSheet.create({
  alert: {
    marginTop: 18,
    paddingVertical: space[3],
    paddingHorizontal: space[4],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.alertErrorBorder,
    backgroundColor: color.red100,
  },
  text: { color: color.alertErrorText, fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 19 },
});
