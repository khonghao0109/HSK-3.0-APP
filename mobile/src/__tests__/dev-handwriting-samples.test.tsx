/** The screen that collects handwriting samples (Q512): development variant only; writes to the phone, never to the network. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { BackHandler, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { disk, fail, PICKED } from '../../test-support/fake-files';
import DevHandwritingSamples from '../app/dev-handwriting-samples';
import { SAMPLE_CHARACTERS } from '../handwriting/sample-characters';
import { allSamples, loadSamples, saveSample } from '../handwriting/sample-store';
import { makeSample, parseSamples } from '../handwriting/sample-format';

jest.mock('expo-file-system', () => jest.requireActual<typeof import('../../test-support/fake-files')>('../../test-support/fake-files'));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('expo-router', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Redirect: ({ href }: { href: string }) => <Text>redirect:{href}</Text>,
    Stack: { Screen: ({ options }: { options: { gestureEnabled: boolean } }) => <Text>{`swipe back: ${options.gestureEnabled}`}</Text> },
    router: { back: jest.fn(), replace: jest.fn(), canGoBack: () => false },
  };
});
const mockExtra = { appVariant: 'development' };
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return { extra: mockExtra };
    },
  },
}));

const PAD = 'Khung viết tay: dùng ngón tay để viết chữ Hán';
const [first, second, third] = SAMPLE_CHARACTERS;
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
let fetched: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  disk.clear();
  Object.assign(fail, { write: false, move: false, pick: false });
  mockExtra.appVariant = 'development';
  jest.replaceProperty(Platform, 'OS', 'android');
  fetched = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
});
afterEach(() => {
  expect(fetched).not.toHaveBeenCalled();
  jest.restoreAllMocks();
});

const show = () =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <DevHandwritingSamples />
    </SafeAreaProvider>,
  );
const press = (name: string) => act(async () => void fireEvent.press(screen.getByRole('button', { name })));
const at = (x: number, y: number, timestamp: number) => ({ nativeEvent: { locationX: x, locationY: y, pageX: x + 16, pageY: y + 200, timestamp } });
async function stroke(from: number) {
  // Every character has a new pad, which the phone lays out before a finger can reach it.
  await act(async () => void fireEvent(screen.getByTestId('sample-pad'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 358, height: 300 } } }));
  const pad = screen.getByLabelText(PAD);
  await act(async () => void pad.props.onResponderGrant(at(50, 60, from)));
  await act(async () => void pad.props.onResponderMove(at(90, 60, from + 16)));
  await act(async () => void pad.props.onResponderRelease());
}
async function start(writer = 'P1', mode?: string) {
  await show();
  await act(async () => void fireEvent.changeText(screen.getByLabelText('Mã người viết'), writer));
  if (mode) await act(async () => void fireEvent.press(screen.getByRole('radio', { name: mode })));
  await press('Bắt đầu viết');
}

it('sends the release home', async () => {
  mockExtra.appVariant = 'release';
  await show();
  expect(screen.getByText('redirect:/')).toBeTruthy();
  expect(screen.queryByText('Bắt đầu viết')).toBeNull();
});

describe('before writing', () => {
  it.each(['', 'Lan', 'P', 'lan@x.vn'])('does not start with "%s" as the code, and says what a code is', async (code) => {
    await start(code);
    expect(screen.queryByLabelText(PAD)).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent('Mã gồm một chữ cái và số, ví dụ P1. Không nhập tên.');
  });

  it('takes the code in small letters', async () => {
    await start(' p1 ');
    expect(screen.getByLabelText(PAD)).toBeTruthy();
  });

  it('goes on at the first character this person has not written in this mode', async () => {
    const written = { writer: 'P1', platform: 'android', pad: { width: 1, height: 1 }, strokes: [{ points: [[1, 1]], times: [0] }] } as const;
    saveSample(makeSample({ ...written, hanzi: first.hanzi, mode: 'normal' }));
    await start();
    expect(screen.getByText(second.hanzi)).toBeTruthy();
    expect(screen.getByText('1/150')).toBeTruthy();
  });

  it('refuses to start over a file it cannot read', async () => {
    disk.set('file:///data/documents/handwriting-samples/P1-normal.json', 'broken');
    await start();
    expect(screen.queryByLabelText(PAD)).toBeNull();
    expect(screen.getByText('Không đọc được tệp mẫu của P1. Tệp được giữ nguyên trên máy.')).toBeTruthy();
    expect(screen.getByText('Không đọc được các mẫu đã lưu. Tệp được giữ nguyên trên máy.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Xuất tệp' })).toBeNull();
  });
});

describe('writing', () => {
  it('shows the character with its pinyin, and saves the strokes with their times and the size of the pad', async () => {
    await start();
    expect(screen.getByText(first.hanzi)).toBeTruthy();
    expect(screen.getByText(first.pinyin)).toBeTruthy();
    await stroke(7000);
    await stroke(7300);
    await press('Lưu và chữ tiếp');
    expect(loadSamples('P1', 'normal')).toEqual([
      {
        schemaVersion: 1,
        hanzi: first.hanzi,
        writer: 'P1',
        mode: 'normal',
        platform: 'android',
        pad: { width: 358, height: 300 },
        strokes: [[[50, 60, 0], [90, 60, 16]], [[50, 60, 300], [90, 60, 316]]],
      },
    ]);
    expect(screen.getByText(second.hanzi)).toBeTruthy();
    expect(screen.getByText('1/150')).toBeTruthy();
    // The next character starts on an empty pad.
    expect(screen.getByRole('button', { name: 'Lưu và chữ tiếp' })).toBeDisabled();
  });

  it('undoes the last stroke, clears them all, and counts time from the first stroke that is left', async () => {
    await start();
    await stroke(1000);
    await stroke(2000);
    await press('Xóa nét đã viết');
    expect(screen.getByRole('button', { name: 'Hoàn tác' })).toBeDisabled();
    await stroke(3000);
    await stroke(4000);
    await press('Hoàn tác');
    await press('Lưu và chữ tiếp');
    expect(loadSamples('P1', 'normal')[0].strokes).toEqual([[[50, 60, 0], [90, 60, 16]]]);
  });

  it('keeps the two modes apart, and says what to do in the second', async () => {
    await start('P1', 'Cố ý sai thứ tự nét');
    expect(screen.getByText('Viết đúng chữ nhưng cố ý đổi thứ tự các nét.')).toBeTruthy();
    await stroke(1);
    await press('Lưu và chữ tiếp');
    expect(loadSamples('P1', 'wrong-order')).toHaveLength(1);
    expect(loadSamples('P1', 'normal')).toEqual([]);
  });

  it('says whose samples these are and in which mode, all the time', async () => {
    await start('P2');
    expect(screen.getByText('P2 · Viết bình thường')).toBeTruthy();
    await stroke(1);
    await press('Lưu và chữ tiếp');
    expect(screen.getByText('P2 · Viết bình thường')).toBeTruthy();
  });

  it('turns the iOS swipe back off: it would take a stroke from the left for "go back"', async () => {
    await start();
    expect(screen.getByText('swipe back: false')).toBeTruthy();
    await press('Dừng');
    expect(screen.getByText('swipe back: true')).toBeTruthy();
  });

  it('does not leave on the Android back swipe, which a stroke from the edge can be taken for', async () => {
    const listeners = new Set<Parameters<typeof BackHandler.addEventListener>[1]>();
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, listener) => {
      listeners.add(listener);
      return { remove: () => void listeners.delete(listener) };
    });
    await start();
    await stroke(1);
    expect([...listeners].map((back) => back({} as never))).toEqual([true]);
    expect(screen.getByRole('button', { name: 'Lưu và chữ tiếp' })).toBeEnabled();
    // Off the writing screen, back is the phone's own again.
    await press('Dừng');
    expect(listeners.size).toBe(0);
  });

  it('keeps a palm or a second finger out of the stroke', async () => {
    await start();
    const pad = screen.getByLabelText(PAD);
    await act(async () => void fireEvent(screen.getByTestId('sample-pad'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 358, height: 300 } } }));
    const touch = (identifier: number, x: number, t: number) => ({ nativeEvent: { ...at(x, 60, t).nativeEvent, identifier } });
    await act(async () => void pad.props.onResponderGrant(touch(0, 50, 100)));
    await act(async () => void pad.props.onResponderMove(touch(0, 60, 110)));
    await act(async () => void pad.props.onResponderMove(touch(1, 300, 112)));
    await act(async () => void pad.props.onResponderEnd(touch(1, 300, 115)));
    await act(async () => void pad.props.onResponderMove(touch(0, 70, 120)));
    // The writing finger lifts first; what the palm does after that is no stroke.
    await act(async () => void pad.props.onResponderEnd(touch(0, 70, 130)));
    await act(async () => void pad.props.onResponderMove(touch(1, 310, 140)));
    await act(async () => void pad.props.onResponderRelease(touch(1, 310, 150)));
    await press('Lưu và chữ tiếp');
    expect(loadSamples('P1', 'normal')[0].strokes).toEqual([[[50, 60, 0], [60, 60, 10], [70, 60, 20]]]);
  });

  it('skips a character without saving it', async () => {
    await start();
    await stroke(1);
    await press('Bỏ qua');
    expect(allSamples()).toEqual([]);
    expect(screen.getByText(second.hanzi)).toBeTruthy();
    expect(screen.getByText('0/150')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hoàn tác' })).toBeDisabled();
  });

  it('keeps the drawing when it cannot be saved, and saves it on the next try', async () => {
    await start();
    await stroke(1);
    fail.write = true;
    await press('Lưu và chữ tiếp');
    expect(screen.getByRole('alert')).toHaveTextContent('Chưa lưu được mẫu. Hãy thử lại.');
    expect(screen.getByText(first.hanzi)).toBeTruthy();
    fail.write = false;
    await press('Lưu và chữ tiếp');
    expect(loadSamples('P1', 'normal')).toHaveLength(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('after the last character goes back to the start and says how many were skipped', async () => {
    for (const { hanzi } of SAMPLE_CHARACTERS.slice(0, -2)) saveSample(makeSample({ hanzi, writer: 'P1', mode: 'normal', platform: 'android', pad: { width: 1, height: 1 }, strokes: [{ points: [[1, 1]], times: [0] }] }));
    await start();
    await press('Bỏ qua');
    await stroke(1);
    await press('Lưu và chữ tiếp');
    expect(screen.getByText('Đã tới cuối danh sách. Còn 1 chữ bỏ qua: bấm Bắt đầu viết để viết tiếp.')).toBeTruthy();
    expect(screen.getByText('P1 · Viết bình thường: 149/150')).toBeTruthy();
  });
});

describe('taking the samples out of the phone', () => {
  const two = async () => {
    await start();
    await stroke(1);
    await press('Lưu và chữ tiếp');
    await stroke(1);
    await press('Lưu và chữ tiếp');
    expect(screen.getByText(third.hanzi)).toBeTruthy();
    await press('Dừng');
  };

  it('Android: writes one file with every sample to the folder the person picks', async () => {
    await two();
    await press('Xuất tệp');
    const [uri, text] = [...disk].find(([file]) => file.startsWith(PICKED)) ?? ['', ''];
    expect(uri).toMatch(/\/handwriting-samples-\d{8}-\d{6}\.json$/);
    expect(parseSamples(text)).toEqual(allSamples());
    expect(screen.getByText(/^Đã xuất 2 mẫu ra tệp handwriting-samples-/)).toBeTruthy();
  });

  it('Android: says so when no file was written, and the samples stay', async () => {
    await two();
    fail.pick = true;
    await press('Xuất tệp');
    expect(screen.getByRole('alert')).toHaveTextContent('Chưa xuất được tệp. Mẫu vẫn còn trên máy.');
    expect(allSamples()).toHaveLength(2);
  });

  it('copies the same list as text', async () => {
    await two();
    await press('Sao chép JSON');
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(JSON.stringify(allSamples()));
    expect(screen.getByText('Đã sao chép 2 mẫu.')).toBeTruthy();
  });

  it('says so when the text cannot be copied', async () => {
    await two();
    jest.mocked(Clipboard.setStringAsync).mockRejectedValueOnce(new Error('too large'));
    await press('Sao chép JSON');
    expect(screen.getByRole('alert')).toHaveTextContent('Chưa sao chép được. Mẫu vẫn còn trên máy.');
  });

  it('iOS: shows where the files are instead of the folder picker', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await two();
    expect(screen.queryByRole('button', { name: 'Xuất tệp' })).toBeNull();
    expect(screen.getByText('Tệp mẫu: Documents/handwriting-samples/')).toBeTruthy();
    expect(loadSamples('P1', 'normal')[0].platform).toBe('ios');
  });

  it('has nothing to take out before the first sample', async () => {
    await show();
    expect(screen.queryByRole('button', { name: 'Sao chép JSON' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Xuất tệp' })).toBeNull();
  });
});
