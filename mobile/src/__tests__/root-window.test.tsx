/** The window behind every screen takes the theme's canvas, so a tab change in dark shows no white frame (Q559). */
import * as RN from 'react-native';
import { renderRouter } from 'expo-router/testing-library';
import * as SystemUI from 'expo-system-ui';

import RootLayout from '../app/_layout';

jest.mock('expo-system-ui', () => ({ setBackgroundColorAsync: jest.fn(() => Promise.resolve()) }));
jest.mock('expo-font', () => ({ ...jest.requireActual<object>('expo-font'), useFonts: () => [true, null] }));
jest.mock('../audio/practice-recorder', () => ({ useSweepLeftoverTakes: () => undefined }));
jest.mock('../reminders/reminder-sync', () => ({ ReminderSync: () => null }));
jest.mock('../auth/app-session', () => ({ getAppSession: () => ({ getStatus: () => 'signed-in', subscribe: () => () => undefined }) }));

const scheme = jest.spyOn(RN, 'useColorScheme');

it.each([
  ['dark', '#0a1a1c'],
  ['light', '#f7fcfa'],
] as const)('paints the window with the %s canvas', async (side, canvas) => {
  scheme.mockReturnValue(side);
  await renderRouter({ _layout: RootLayout, index: () => null });
  expect(SystemUI.setBackgroundColorAsync).toHaveBeenLastCalledWith(canvas);
});
