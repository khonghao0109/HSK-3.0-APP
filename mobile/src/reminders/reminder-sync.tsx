/**
 * M7.3: keeps the phone's reminders in step with the goal (the web may change it): on start, back to
 * the foreground at most once an hour, and right after a lesson is finished here. Signed out or
 * expired, the schedule and the reminders already shown are cleared. A tap on a reminder opens the
 * learning home, or the first screen unless signed in.
 * https://docs.expo.dev/versions/v58.0.0/sdk/notifications/
 */
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useSession, useSessionStatus } from '../auth/session-context';
import { clearReminders, syncReminders } from './reminders';
import { onStudied } from './studied';

const HOUR = 60 * 60 * 1000;

// Shown also while the app is open; the reminder is a quiet one.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

export function ReminderSync() {
  const session = useSession();
  const status = useSessionStatus();
  // Kept across status changes: 'unknown' → 'signed-in' (restore finishing) is the same session.
  const last = useRef(0);

  useEffect(() => {
    // '/' restores the session and goes on to the home or to welcome.
    const subscription = Notifications.addNotificationResponseReceivedListener(() =>
      router.navigate(session.getStatus() === 'signed-in' ? '/home' : '/'),
    );
    return () => subscription.remove();
  }, [session]);

  useEffect(() => {
    if (status === 'signed-out' || status === 'expired') {
      last.current = 0;
      void clearReminders().catch(() => undefined);
      return;
    }
    // 'unknown' too: a cold start on a deep link never runs restore() (index.tsx), yet requests work.
    const sync = (force: boolean) => {
      if (!force && Date.now() - last.current < HOUR) return;
      last.current = Date.now();
      void syncReminders(session).catch(() => undefined);
    };
    sync(last.current === 0);
    const app = AppState.addEventListener('change', (next) => next === 'active' && sync(false));
    const off = onStudied(() => sync(true));
    return () => {
      app.remove();
      off();
    };
  }, [status, session]);

  return null;
}
