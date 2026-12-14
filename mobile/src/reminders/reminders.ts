/**
 * M7.3 (Q484, Q485): study reminders as local notifications. The app owns every scheduled
 * notification (Q484: reminders only), so a sync clears them all and schedules again from the goal.
 * The server only learns "the app reminds" (PUT /users/me/reminder-device), never a device id:
 * no push token is ever asked for. https://docs.expo.dev/versions/v58.0.0/sdk/notifications/
 */
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import { requestJson } from '../api/client';
import { parseCurrentGoal } from '../api/onboarding-contract';
import { ApiError, type AuthSession } from '../auth/session';
import { REMINDER_TITLE, reminderBody, reminderTimes } from './reminder-plan';
import { studiedOn } from './studied';

type Requester = Pick<AuthSession, 'request'>;

/** The Android channel "Nhắc học"; the system shows its name in the app's notification settings. */
export const REMINDER_CHANNEL = 'study-reminders';

/** Android asks for the permission only once a channel exists (Android 13+). */
export async function ensureReminderChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL, {
    name: 'Nhắc học',
    importance: AndroidImportance.DEFAULT,
  });
}

const tellServer = (session: Requester, active: boolean) =>
  requestJson(session, '/users/me/reminder-device', () => null, { method: 'PUT', body: { active } });

/**
 * Reads the goal, then schedules the next reminders (reminder on and permission granted) or clears
 * them, and tells the server which. A failed goal read changes nothing (offline keeps the schedule).
 */
export function syncReminders(session: Requester, now = new Date()): Promise<'scheduled' | 'off'> {
  return oneAtATime(() => sync(session, now));
}

// Every caller (start, foreground, screens, sign-out) waits its turn: two runs interleaving their
// cancel and schedule steps would leave two schedules, or an older goal winning.
let queue: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(run: () => Promise<T>): Promise<T> {
  const next = queue.then(run);
  queue = next.catch(() => undefined);
  return next;
}

async function sync(session: Requester, now: Date): Promise<'scheduled' | 'off'> {
  const goal = await requestJson(session, '/onboarding/goals/current', parseCurrentGoal);
  const { granted } = await Notifications.getPermissionsAsync();
  const time = goal?.reminderEnabled && granted ? goal.reminderTime : null;
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (goal && time) {
    await ensureReminderChannel();
    const content = { title: REMINDER_TITLE, body: reminderBody(goal.dailyMinutes), data: { url: '/home' } };
    for (const date of reminderTimes(now, time, await studiedOn(now))) {
      await Notifications.scheduleNotificationAsync({
        content,
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: REMINDER_CHANNEL },
      });
    }
  }
  await tellServer(session, time !== null);
  return time ? 'scheduled' : 'off';
}

/** Sign-out: the server first (while the token works; ignored offline), then the phone's schedule. */
export function stopReminders(session: Requester): Promise<void> {
  return oneAtATime(async () => {
    await tellServer(session, false).catch(() => undefined);
    await clearReminders();
  });
}

/** "Tắt nhắc học" of the consent screen: the goal's reminder goes off, then as at sign-out. No goal (404): nothing reminds. */
export async function turnOffReminders(session: Requester): Promise<void> {
  await requestJson(session, '/onboarding/goals/current/reminder', () => null, { method: 'PUT', body: { reminderEnabled: false } }).catch(
    (error: unknown) => {
      if (!(error instanceof ApiError && error.status === 404)) throw error;
    },
  );
  await stopReminders(session);
}

/** Signed out: nothing more to come, and nothing left in the tray that would open the app's home. */
export async function clearReminders(): Promise<void> {
  await Promise.all([Notifications.cancelAllScheduledNotificationsAsync(), Notifications.dismissAllNotificationsAsync()]);
}
