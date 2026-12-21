/**
 * Q486: the notification permission is asked when the learner turns "Nhắc học" on, after the Q487
 * explanation [Tiếp tục / Để sau], as the camera's. Asked once at a time; the explanation closes
 * while the system asks (TL review N2 of M7.5a). Android shows its dialog only once a channel exists.
 * https://docs.expo.dev/versions/v58.0.0/sdk/notifications/
 */
import * as Notifications from 'expo-notifications';
import { useCallback, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { font, fontSize, space } from '../theme/tokens';
import { makeStyles } from '../theme/theme';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { REMINDER_COPY, REMINDER_WHY } from './reminder-plan';
import { ensureReminderChannel } from './reminders';

export function useNotificationAccess() {
  const styles = useStyles();
  const [why, setWhy] = useState<string | null>(null);
  const answer = useRef<(go: boolean) => void>(() => undefined);
  const asking = useRef<Promise<boolean> | null>(null);

  /** true once notifications may be shown; false when refused, later, or refused for good. */
  const ask = useCallback((time: string) => {
    asking.current ??= (async () => {
      const now = await Notifications.getPermissionsAsync();
      if (now.granted) return true;
      if (!now.canAskAgain) return false;
      const go = await new Promise<boolean>((resolve) => {
        answer.current = resolve;
        setWhy(time);
      });
      setWhy(null);
      if (!go) return false;
      await ensureReminderChannel();
      return (await Notifications.requestPermissionsAsync()).granted;
    })().finally(() => {
      asking.current = null;
    });
    return asking.current;
  }, []);

  const explanation = (
    <Dialog open={why !== null} testID="reminder-why-dialog" title={REMINDER_COPY.name} onClose={() => answer.current(false)}>
      <Text style={styles.text}>{REMINDER_WHY(why ?? '')}</Text>
      <View style={styles.buttons}>
        <Button label="Để sau" size="md" variant="outline" onPress={() => answer.current(false)} />
        <Button label="Tiếp tục" size="md" onPress={() => answer.current(true)} />
      </View>
    </Dialog>
  );

  return { ask, explanation };
}

const useStyles = makeStyles(({ semantic }) => ({
  // As the camera's dialog of Nhận diện chữ (ocr.tsx).
  text: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textBody },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space[2], marginTop: space[2] },
}));
