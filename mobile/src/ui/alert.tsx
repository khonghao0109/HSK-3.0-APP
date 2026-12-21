import { StyleSheet, Text } from 'react-native';

import { color, font, fontSize, radius, space } from '../theme/tokens';
import { Rise } from './rise';
import { useAnnounce } from './use-announce';

/** `.alert--error`; reads its message out when it appears or changes (use-announce.ts): callers do not announce it again. */
export function ErrorAlert({ message }: { message: string | null }) {
  useAnnounce(message);
  if (!message) return null;
  return (
    <Rise accessible accessibilityRole="alert" style={styles.alert}>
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
