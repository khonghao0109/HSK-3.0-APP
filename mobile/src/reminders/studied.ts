/**
 * M7.3: the day a lesson or topic was last finished on this phone (its own clock), so that day's
 * reminder is skipped. Kept on the phone only; listeners redo the schedule.
 */
import * as SecureStore from 'expo-secure-store';

const KEY = 'reminders.studied-day';
const listeners = new Set<() => void>();

const dayOf = (at: Date) => `${at.getFullYear()}-${at.getMonth() + 1}-${at.getDate()}`;

export async function markStudied(at = new Date()): Promise<void> {
  await SecureStore.setItemAsync(KEY, dayOf(at)).catch(() => undefined);
  listeners.forEach((listener) => listener());
}

export async function studiedOn(at: Date): Promise<boolean> {
  return ((await SecureStore.getItemAsync(KEY).catch(() => null)) ?? '') === dayOf(at);
}

export function onStudied(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
