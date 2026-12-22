import { Text } from 'react-native';

import { makeStyles } from '../theme/theme';
import { font, fontSize, radius, space } from '../theme/tokens';
import { Rise } from './rise';
import { useAnnounce } from './use-announce';

/** `.alert--error`; reads its message out when it appears, changes or `announceKey` changes (use-announce.ts): callers do not announce it again. */
export function ErrorAlert({ message, announceKey }: { message: string | null; announceKey?: unknown }) {
  const styles = useStyles();
  useAnnounce(message, announceKey);
  if (!message) return null;
  return (
    <Rise accessible accessibilityRole="alert" style={styles.alert}>
      <Text style={styles.text}>{message}</Text>
    </Rise>
  );
}

const useStyles = makeStyles(({ color }) => ({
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
}));
