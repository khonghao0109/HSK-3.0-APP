/**
 * Hồ sơ › "Tùy chọn thông báo" (M7.3, Q485-Q487; mockup mobile/notifications.html, only "Nhắc học" as
 * the web's Hồ sơ F3): one switch and the time of the current goal's reminder (PUT …/reminder), the
 * permission asked when it is turned on (Q486), and "notifications are off" with the Settings.
 * No quiet hours, no weekdays (PO 11/12).
 */
import * as Notifications from 'expo-notifications';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, ScrollView, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { requestJson } from '../api/client';
import { makeStyles, useTheme } from '../theme/theme';
import { parseCurrentGoal } from '../api/onboarding-contract';
import { useSession } from '../auth/session-context';
import { useResource } from '../learn/use-resource';
import { LEGAL, switchError } from '../profile/profile-model';
import { REMINDER_COPY, REMINDER_DENIED, REMINDER_TIMES } from '../reminders/reminder-plan';
import { syncReminders } from '../reminders/reminders';
import { useNotificationAccess } from '../reminders/use-notification-access';
import { font, fontSize, LEARNER_MAX_WIDTH, radius, space } from '../theme/tokens';
import { ErrorAlert } from '../ui/alert';
import { AppBar } from '../ui/app-bar';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';
import { PressScale } from '../ui/press-scale';
import { Rise } from '../ui/rise';
import { ScreenState } from '../ui/screen-state';
import { useAnnounce } from '../ui/use-announce';

export default function NotificationsScreen() {
  const styles = useStyles();
  const { color, semantic } = useTheme();
  const session = useSession();
  const { data: goal, status, retry } = useResource((s) => requestJson(s, '/onboarding/goals/current', parseCurrentGoal));
  const { ask, explanation } = useNotificationAccess();
  const [chosen, setChosen] = useState<{ on: boolean; time: string } | null>(null);
  // Only a refusal by the system is "off in the settings"; never asked ("Để sau") is not.
  const [refused, setRefused] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  // While the learner is being asked, nothing is "off" yet.
  const [asking, setAsking] = useState(false);
  const saving = useRef(false);

  const readPermission = useCallback(
    () => Notifications.getPermissionsAsync().then((now) => setRefused(!now.granted && now.status === 'denied')).catch(() => undefined),
    [],
  );
  // Back from the Settings, the permission may have changed.
  useEffect(() => {
    void readPermission();
    const subscription = AppState.addEventListener('change', (next) => next === 'active' && void readPermission());
    return () => subscription.remove();
  }, [readPermission]);

  const on = chosen?.on ?? goal?.reminderEnabled ?? false;
  const time = chosen?.time ?? goal?.reminderTime ?? '19:00';
  const denied = on && refused && !asking;
  // Read when the learner's own switch meets a refusal, not when the screen opens on one.
  useAnnounce(denied && chosen ? REMINDER_DENIED : null);

  /** Saves the switch and time even when notifications are refused: the email then goes on (Q485). */
  const save = async (nextOn: boolean, nextTime: string) => {
    if (saving.current) return;
    saving.current = true;
    const before = { on, time };
    setChosen({ on: nextOn, time: nextTime });
    setFailed(null);
    try {
      // Q486: asked when it is turned on, not on another time.
      if (nextOn && !on) {
        setAsking(true);
        await ask(nextTime).finally(() => setAsking(false));
      }
      await requestJson(session, '/onboarding/goals/current/reminder', () => null, {
        method: 'PUT',
        body: nextOn ? { reminderEnabled: true, reminderTime: nextTime } : { reminderEnabled: false },
      });
      await syncReminders(session).catch(() => undefined);
    } catch (error) {
      setChosen(before);
      setFailed(switchError(error));
    } finally {
      await readPermission();
      saving.current = false;
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <AppBar title={REMINDER_COPY.row} backLabel={LEGAL.back} fallback="/profile" />
      <ScrollView style={styles.body} contentContainerStyle={styles.content}>
        {status !== 'ready' ? (
          <ScreenState status={status} onRetry={retry} />
        ) : goal ? (
          <Rise style={styles.column}>
            <View style={styles.card}>
              <View style={styles.row}>
                <Icon name="bell" size={22} color={semantic.textBrand} />
                <View style={styles.text}>
                  <Text style={styles.name}>{REMINDER_COPY.name}</Text>
                  <Text style={styles.hint}>{REMINDER_COPY.hint}</Text>
                </View>
                <Switch
                  accessibilityLabel={REMINDER_COPY.name}
                  value={on}
                  onValueChange={(next) => void save(next, time)}
                  trackColor={{ true: semantic.trackOn, false: semantic.trackOff }}
                  thumbColor={color.paper}
                  ios_backgroundColor={semantic.trackOff}
                />
              </View>
              {on ? (
                <View style={styles.times} accessibilityRole="radiogroup" accessibilityLabel="Giờ học mỗi ngày">
                  {REMINDER_TIMES.map((t) => (
                    <PressScale
                      key={t}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: t === time }}
                      onPress={() => t !== time && void save(true, t)}
                      style={[styles.time, t === time && styles.timeOn]}
                    >
                      <Text style={[styles.timeText, t === time && styles.timeTextOn]}>{t}</Text>
                    </PressScale>
                  ))}
                </View>
              ) : null}
              {denied ? (
                <View style={styles.denied}>
                  <Text style={styles.deniedText}>{REMINDER_DENIED}</Text>
                  <Button label={REMINDER_COPY.openSettings} size="md" variant="outline" onPress={() => void Linking.openSettings().catch(() => undefined)} />
                </View>
              ) : null}
              <ErrorAlert message={failed} />
            </View>
          </Rise>
        ) : null}
      </ScrollView>
      {explanation}
    </SafeAreaView>
  );
}

const useStyles = makeStyles(({ semantic, card }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  content: { padding: space[4], alignItems: 'center' },
  column: { width: '100%', maxWidth: LEARNER_MAX_WIDTH },
  card: { ...card, gap: space[3], padding: space[4], borderRadius: radius.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  text: { flex: 1, gap: 2 },
  name: { fontFamily: font.sansSemiBold, fontSize: fontSize.base, color: semantic.textStrong },
  hint: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  // As the onboarding plan's time chips.
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  time: { minHeight: 44, minWidth: 72, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[3], borderRadius: radius.pill, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  timeOn: { backgroundColor: semantic.actionPrimary, borderColor: semantic.actionPrimary },
  timeText: { fontFamily: font.sansMedium, fontSize: fontSize.md, color: semantic.textStrong },
  timeTextOn: { color: semantic.onAction },
  denied: { gap: space[2] },
  deniedText: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textBody },
}));
