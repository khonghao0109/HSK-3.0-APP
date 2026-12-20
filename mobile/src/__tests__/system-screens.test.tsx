/** The 404 and the crash screen of the app instead of expo-router's own (M-F2b; Q552). */
import { act, fireEvent, screen } from '@testing-library/react-native';
import { router, usePathname } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { Text } from 'react-native';

import * as layout from '../app/_layout';
import NotFound from '../app/+not-found';

let mockStatus = 'signed-in';
let mockSync: () => null = () => null;
jest.mock('expo-font', () => ({ ...jest.requireActual<object>('expo-font'), useFonts: () => [true, null] }));
jest.mock('../audio/practice-recorder', () => ({ useSweepLeftoverTakes: () => undefined }));
jest.mock('../reminders/reminder-sync', () => ({ ReminderSync: () => mockSync() }));
jest.mock('../auth/app-session', () => ({ getAppSession: () => ({ getStatus: () => mockStatus, subscribe: () => () => undefined }) }));

let broken = true;
function Lesson() {
  if (broken) throw new Error('secret detail of the crash');
  return <Text>bài học</Text>;
}
const Where = () => <Text>{`ở ${usePathname()}`}</Text>;
const app = (initialUrl: string) =>
  renderRouter({ _layout: layout, '+not-found': NotFound, index: Where, home: Where, lesson: Lesson }, { initialUrl });
const press = (name: string) => act(async () => void fireEvent.press(screen.getByRole('button', { name })));

beforeEach(() => {
  mockStatus = 'signed-in';
  broken = true;
});
afterEach(() => jest.restoreAllMocks());

describe('a route that does not exist', () => {
  it('says so in Vietnamese and leads home', async () => {
    await app('/khong-co');
    expect(screen.getByRole('header', { name: 'Không tìm thấy trang' })).toBeTruthy();
    expect(screen.getByText('Trang bạn mở không tồn tại hoặc đã bị gỡ.')).toBeTruthy();
    // Opened by a link: nothing underneath to go back to.
    expect(screen.queryByRole('button', { name: 'Quay lại' })).toBeNull();
    await press('Về Trang chủ');
    expect(screen.getByText('ở /home')).toBeTruthy();
  });

  it('goes back to the screen it was opened from', async () => {
    await app('/home');
    await act(async () => router.push('/khong-co'));
    await press('Quay lại');
    expect(screen.getByText('ở /home')).toBeTruthy();
  });

  it('starts the app over for someone who is not signed in yet', async () => {
    mockStatus = 'signed-out';
    await app('/khong-co');
    await press('Về Trang chủ');
    expect(screen.getByText('ở /')).toBeTruthy();
  });
});

describe('a screen that crashes', () => {
  // React reports the error it hands to the boundary.
  beforeEach(() => void jest.spyOn(console, 'error').mockImplementation(() => undefined));
  const crashed = () => screen.queryByText('Đã có lỗi xảy ra');

  it('opened by a link: shows the crash screen, without the details, and tries again', async () => {
    await app('/lesson');
    expect(crashed()).toBeTruthy();
    expect(screen.queryByText(/secret detail/)).toBeNull();
    await press('Thử lại');
    expect(crashed()).toBeTruthy();
    broken = false;
    await press('Thử lại');
    expect(screen.getByText('bài học')).toBeTruthy();
  });

  it('"Thử lại" draws that same screen again, with the one it was opened from still underneath', async () => {
    await app('/home');
    await act(async () => router.push('/lesson'));
    expect(crashed()).toBeTruthy();
    broken = false;
    await press('Thử lại');
    expect(screen.getByText('bài học')).toBeTruthy();
    expect(screen).toHavePathname('/lesson');
    await act(async () => router.back());
    expect(screen).toHavePathname('/home');
    expect(screen.getByText('ở /home')).toBeTruthy();
  });

  it.each([
    ['signed-in', '/home'],
    ['signed-out', '/'],
  ])('"Về Trang chủ" leaves a screen that keeps crashing: %s goes to %s', async (status, home) => {
    mockStatus = status;
    await app('/home');
    await act(async () => router.push('/lesson'));
    await press('Thử lại');
    expect(crashed()).toBeTruthy();
    await press('Về Trang chủ');
    expect(crashed()).toBeNull();
    expect(screen.getByText(`ở ${home}`)).toBeTruthy();
    // The crashed screen is gone, not waiting underneath.
    expect(router.canGoBack()).toBe(false);
  });

  it('"Về Trang chủ" opens a fresh home when it was home that crashed', async () => {
    const Home = () => (broken ? <Lesson /> : <Where />);
    await renderRouter({ _layout: layout, index: Where, home: Home }, { initialUrl: '/home' });
    expect(crashed()).toBeTruthy();
    broken = false;
    await press('Về Trang chủ');
    expect(screen.getByText('ở /home')).toBeTruthy();
  });
});

describe('the root layout itself crashes', () => {
  beforeEach(() => void jest.spyOn(console, 'error').mockImplementation(() => undefined));

  it.each([
    ['Thử lại', '/home'],
    ['Về Trang chủ', '/'],
  ])('shows the crash screen without a session to ask; "%s" starts again at %s', async (name, path) => {
    mockSync = () => {
      throw new Error('provider');
    };
    await app('/home');
    expect(screen.getByText('Đã có lỗi xảy ra')).toBeTruthy();
    mockSync = () => null;
    await press(name);
    expect(screen.getByText(`ở ${path}`)).toBeTruthy();
  });
});
