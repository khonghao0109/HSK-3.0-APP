/** Takes left behind by a run of the app that was killed are deleted when it starts again (Q386). */
import { render } from '@testing-library/react-native';
import { Platform } from 'react-native';

import RootLayout from '../app/_layout';
import { deleteTake, sweepRecordings } from '../audio/recordings';
import { media } from '../../test-support/fake-media';

jest.mock('expo-file-system', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoFileSystem);
jest.mock('expo-audio', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoAudio);
jest.mock('expo-font', () => ({ useFonts: () => [false, null] }));

const IOS_TAKE = 'file:///data/cache/ExpoAudio/recording-1.m4a';
const IOS_SCOPED_TAKE = 'file:///data/cache/ExponentExperienceData/hsk-mobile/ExpoAudio/recording-1.m4a';
const ANDROID_TAKE = 'file:///data/cache/Audio/recording-1.m4a';
const OTHER = 'file:///data/cache/other/keep.png';

beforeEach(() => media.reset());
afterEach(() => jest.restoreAllMocks());

it('deletes every take at app start, also where Expo Go on iOS puts them, and nothing else', async () => {
  [IOS_TAKE, IOS_SCOPED_TAKE, OTHER].forEach((file) => media.files.add(file));
  await render(<RootLayout />);
  expect([...media.files]).toEqual([OTHER]);
});

it('deletes every take at app start on Android', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  [ANDROID_TAKE, OTHER].forEach((file) => media.files.add(file));
  await render(<RootLayout />);
  expect([...media.files]).toEqual([OTHER]);
});

it('never deletes a folder other than the one takes are written to', () => {
  media.files.add(OTHER);
  sweepRecordings(OTHER);
  expect([...media.files]).toEqual([OTHER]);
});

it('knows the folder expo-audio writes to on Android', () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  [ANDROID_TAKE, OTHER].forEach((file) => media.files.add(file));
  sweepRecordings();
  expect([...media.files]).toEqual([OTHER]);
});

it('deletes one take, quietly when it is already gone', () => {
  media.files.add(IOS_TAKE);
  deleteTake(IOS_TAKE);
  expect(media.files.size).toBe(0);
  expect(() => deleteTake(IOS_TAKE)).not.toThrow();
});
