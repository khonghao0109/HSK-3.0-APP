/**
 * M7.3: expo-notifications for every Jest test (Jest uses a root __mocks__ for a node module by itself).
 * jest-expo's native stand-ins return subscriptions without `remove`, so the real JS layer throws on
 * import of the root layout. Tests that look at notifications mock the module themselves.
 */
const subscription = () => ({ remove: jest.fn() });

export const AndroidImportance = { DEFAULT: 3 };
export const SchedulableTriggerInputTypes = { DATE: 'date' };
export const setNotificationHandler = jest.fn();
export const addNotificationResponseReceivedListener = jest.fn(subscription);
export const getPermissionsAsync = jest.fn(async () => ({ granted: false, canAskAgain: true }));
export const requestPermissionsAsync = jest.fn(async () => ({ granted: false, canAskAgain: true }));
export const setNotificationChannelAsync = jest.fn(async () => null);
export const cancelAllScheduledNotificationsAsync = jest.fn(async () => undefined);
export const dismissAllNotificationsAsync = jest.fn(async () => undefined);
export const scheduleNotificationAsync = jest.fn(async () => 'id');
