/** The root stack: no swipe back out of the placement test (leaving it asks first). */
import { render } from '@testing-library/react-native';
import { Stack } from 'expo-router';

import RootLayout from '../app/_layout';

jest.mock('expo-router', () => {
  const Stack = ({ children }: { children: unknown }) => children;
  Stack.Screen = jest.fn(() => null);
  const nav = { dark: false, colors: { background: '', card: '' } };
  // The root layout gives the navigator the theme canvas (review dark).
  const ThemeProvider = ({ children }: { children: unknown }) => children;
  return { Stack, ThemeProvider, DefaultTheme: nav, DarkTheme: { ...nav, dark: true }, router: { replace: jest.fn(), canDismiss: () => false } };
});
jest.mock('expo-file-system', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoFileSystem);
jest.mock('expo-audio', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoAudio);
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));

it('turns the swipe back off on the placement test and in the exam room', async () => {
  await render(<RootLayout />);
  expect(jest.mocked(Stack.Screen).mock.calls.map(([props]) => [props.name, props.options])).toEqual([
    ['onboarding/placement/test/index', { gestureEnabled: false }],
    ['exam/attempt/[attemptId]', { gestureEnabled: false }],
  ]);
});
