/** A press on a tab changes the screen without the transition of the stack, and only that (M-F2a; Q551). */
import { act, fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';

import RootLayout from '../app/_layout';
import { TabBar } from '../ui/tab-bar';

/** Route name → the transition its native screen was last given. */
const mockGiven: Record<string, string | undefined> = {};
jest.mock('react-native-screens', () => ({
  ...jest.requireActual<object>('react-native-screens'),
  ScreenStackItem: ({ screenId, stackAnimation, children }: { screenId: string; stackAnimation?: string; children: React.ReactNode }) => {
    mockGiven[screenId.split(':')[0] ?? ''] = stackAnimation;
    return children;
  },
}));
jest.mock('expo-font', () => ({ ...jest.requireActual<object>('expo-font'), useFonts: () => [true, null] }));
jest.mock('../audio/practice-recorder', () => ({ useSweepLeftoverTakes: () => undefined }));
jest.mock('../reminders/reminder-sync', () => ({ ReminderSync: () => null }));
jest.mock('../auth/app-session', () => ({ getAppSession: () => ({ getStatus: () => 'signed-in', subscribe: () => () => undefined }) }));

it('keeps the transition of any other screen opened while the mark still slides', async () => {
  await renderRouter(
    { _layout: RootLayout, learn: () => <TabBar current="learn" />, courses: () => null, 'review/index': () => <TabBar current="review" /> },
    { initialUrl: '/learn' },
  );
  await act(async () => void fireEvent.press(screen.getByRole('tab', { name: 'Ôn tập' })));
  expect(mockGiven['review/index']).toBe('none');
  // A notification, or a link on the new screen, inside those 300 ms.
  await act(async () => router.push('/courses'));
  expect(mockGiven.courses).toBe('default');
});

it('drops the transition for a press on a tab, and gives it back for the way back', async () => {
  await renderRouter(
    { _layout: RootLayout, learn: () => <TabBar current="learn" />, courses: () => <TabBar current="learn" />, review: () => <TabBar current="review" /> },
    { initialUrl: '/learn' },
  );
  await act(async () => router.push('/courses'));
  expect(mockGiven.courses).toBe('default');

  await act(async () => void fireEvent.press(screen.getAllByRole('tab', { name: 'Ôn tập' }).at(-1)!));
  expect(mockGiven.review).toBe('none');
  // The slide is over: a later "Quay lại" takes the transition the screen has then.
  await act(async () => jest.advanceTimersByTime(400));
  expect(mockGiven.review).toBe('default');

  // A press on the tab that is already open changes nothing.
  await act(async () => void fireEvent.press(screen.getAllByRole('tab', { name: 'Ôn tập' }).at(-1)!));
  expect(mockGiven.review).toBe('default');
});
