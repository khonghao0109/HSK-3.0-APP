/** Tra từ bằng camera (mockup ocr.html, tabs Camera and Hình ảnh; M7.5b Pha B1, Q417-Q421, Q441, Q412). */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Camera } from 'expo-camera';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { AccessibilityInfo, AppState, type AppStateStatus, Linking, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import OcrScreen from '../app/ocr';
import { type AuthSession, NetworkError } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { OCR_ERROR_CODES, OcrError, recognizeHanzi } from '../ocr/hanzi-ocr';
import { deleteOcrPhoto, OCR_TEXT, ocrMessage, sweepOcrPhotos } from '../ocr/ocr-model';
import { STATE_TEXT } from '../ui/screen-state';

const mockLeaves: (() => void)[] = [];
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    Stack: { Screen: () => null },
    router: { navigate: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true },
    useLocalSearchParams: () => ({}),
    useFocusEffect: (effect: () => (() => void) | undefined) =>
      useEffect(() => {
        const cleanup = effect();
        if (cleanup) mockLeaves.push(cleanup);
        return cleanup;
      }, [effect]),
  };
});
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));
const mockCamera = { takePictureAsync: jest.fn(), getAvailableLensesAsync: jest.fn() };
jest.mock('expo-camera', () => {
  const { forwardRef, useImperativeHandle } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Camera: { getCameraPermissionsAsync: jest.fn(), requestCameraPermissionsAsync: jest.fn() },
    CameraView: forwardRef(function CameraView(props: { flash?: string }, ref) {
      useImperativeHandle(ref, () => mockCamera);
      return <View testID="camera-view" accessibilityHint={props.flash} />;
    }),
  };
});
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock('../ocr/hanzi-ocr', () => ({ ...jest.requireActual('../ocr/hanzi-ocr'), recognizeHanzi: jest.fn() }));
jest.mock('../ocr/ocr-model', () => ({ ...jest.requireActual('../ocr/ocr-model'), deleteOcrPhoto: jest.fn(), sweepOcrPhotos: jest.fn() }));
const { router } = jest.requireMock<{ router: { navigate: jest.Mock } }>('expo-router');

const meta = { requestId: 'r', timestamp: '2026-12-10T00:00:00.000Z' };
const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data, meta }));
const word = (id: number, hanzi: string) => ({ id, hanzi, pinyin: 'hǎo', pinyinTone: 'hao3', meanings: [{ en: 'good', vi: 'tốt' }], level: 'HSK 1' });
const request = jest.fn(async (_path: string) => ok([word(7, '好学'), word(9, '好')]));
const session = { request } as Pick<AuthSession, 'request'>;
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const PHOTO = 'file:///cache/ImagePicker/p.jpg';
const SHOT = 'file:///cache/Camera/s.jpg';
const CAMERA_WHY = 'Hán Lộ dùng camera để chụp chữ Hán rồi nhận chữ ngay trên máy. Ảnh không được gửi đi.';
const held = (granted: boolean, canAskAgain: boolean, status = granted ? 'granted' : 'denied') => ({ granted, canAskAgain, status, expires: 'never' });

beforeEach(() => {
  jest.clearAllMocks();
  mockLeaves.length = 0;
  jest.replaceProperty(Platform, 'OS', 'ios');
  jest.mocked(Camera.getCameraPermissionsAsync).mockResolvedValue(held(true, true) as never);
  jest.mocked(Camera.requestCameraPermissionsAsync).mockResolvedValue(held(true, true) as never);
  jest.mocked(launchImageLibraryAsync).mockResolvedValue({ canceled: false, assets: [{ uri: PHOTO, fileSize: 1000 }] } as never);
  jest.mocked(recognizeHanzi).mockResolvedValue({ text: '你好\nHello 好', lines: [] });
  mockCamera.getAvailableLensesAsync.mockResolvedValue(['builtInWideAngleCamera']);
  mockCamera.takePictureAsync.mockResolvedValue({ uri: SHOT });
});
afterEach(() => jest.restoreAllMocks());

async function show() {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={session as never}>
        <OcrScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
}
const press = (label: string) => act(async () => void fireEvent.press(screen.getByLabelText(label)));
/** A promise the test settles itself: a read still running. */
function later<T>() {
  let settle: (value: T) => void = () => undefined;
  const promise = new Promise<T>((resolve) => (settle = resolve));
  return { promise, settle };
}
const pickPhoto = async () => {
  await press('Hình ảnh');
  await press('Chọn ảnh');
};

describe('the screen', () => {
  it('opens on the Camera tab; Viết tay (M7.5a) sits between Camera and Hình ảnh, ocr-handwriting.test', async () => {
    await show();
    expect(screen.getByRole('tab', { name: 'Camera', selected: true })).toBeTruthy();
    expect(screen.getAllByRole('tab').map((tab) => tab.props.accessibilityLabel)).toEqual(['Camera', 'Viết tay', 'Hình ảnh']);
  });

  // RN 0.88: on iOS only the role "tabbar" gives UIAccessibilityTraitTabBar ("tab, 1 of 2"); "tablist" gives no trait.
  // Android reads "tablist" as a tab list. B2 Phần 0, nit 1.
  it.each([
    ['ios', 'tabbar'],
    ['android', 'tablist'],
  ])('%s: the tab row has the role VoiceOver/TalkBack read as tabs (%s)', async (os, role) => {
    jest.replaceProperty(Platform, 'OS', os as 'ios' | 'android');
    await show();
    expect(screen.getByLabelText('Cách nhập chữ').props.accessibilityRole).toBe(role);
  });

  it('offers no "Lưu": the mobile word book does not exist yet', async () => {
    await show();
    await pickPhoto();
    expect(screen.queryByText('Lưu')).toBeNull();
  });

  it('gives the three tips of the mockup, the third adjusted as no "Lưu" (B1)', async () => {
    await show();
    await press('Hướng dẫn nhận diện');
    expect(screen.getByText('Mẹo nhận diện chính xác')).toBeTruthy();
    expect(screen.getByText('Đặt chữ vào giữa khung xanh, đủ sáng và không bị nghiêng.')).toBeTruthy();
    expect(screen.getByText('Viết tay: viết từng chữ một, đúng thứ tự nét nếu có thể.')).toBeTruthy();
    expect(screen.getByText('Chọn kết quả đúng nhất rồi tra từ điển.')).toBeTruthy();
  });
});

describe('a photo from the library', () => {
  it('reads it on the phone, offers each character, and deletes the photo', async () => {
    await show();
    await pickPhoto();
    expect(launchImageLibraryAsync).toHaveBeenCalledWith({ mediaTypes: ['images'], allowsEditing: false, exif: false, quality: 1 });
    expect(recognizeHanzi).toHaveBeenCalledWith(PHOTO);
    expect(deleteOcrPhoto).toHaveBeenCalledWith(PHOTO);
    expect(screen.getByLabelText('Chữ 你')).toBeTruthy();
    expect(screen.getByLabelText('Chữ 好')).toBeTruthy();
    expect(screen.queryByLabelText('Chữ H')).toBeNull();
  });

  it('offers the characters as one choice: a radio group, the picked one checked (B2 Phần 0, nit 2)', async () => {
    await show();
    await pickPhoto();
    expect(screen.getByLabelText('Chọn chữ đúng').props.accessibilityRole).toBe('radiogroup');
    expect(screen.getByRole('radio', { name: 'Chữ 你', checked: true })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Chữ 好', checked: false })).toBeTruthy();
    await press('Chữ 好');
    expect(screen.getByRole('radio', { name: 'Chữ 好', checked: true })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Chữ 你', checked: false })).toBeTruthy();
  });

  it('sends only the character tapped to the dictionary, and opens its entry', async () => {
    await show();
    await pickPhoto();
    await press('Chữ 好');
    await press('Tra cứu từ điển');
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toBe(`/dictionary?query=${encodeURIComponent('好')}`);
    expect(router.navigate).toHaveBeenCalledWith({ pathname: '/dictionary/[id]', params: { id: '9' } });
  });

  it('opens only the entry of that very character, never a longer word that holds it', async () => {
    request.mockResolvedValueOnce(ok([word(7, '好学')]));
    await show();
    await pickPhoto();
    await press('Chữ 好');
    await press('Tra cứu từ điển');
    expect(screen.getByText(OCR_TEXT.notFound)).toBeTruthy();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('reads one photo at a time: a second pick while reading opens nothing', async () => {
    const reading = later<{ text: string; lines: never[] }>();
    jest.mocked(recognizeHanzi).mockReturnValueOnce(reading.promise);
    await show();
    await pickPhoto();
    await press('Chọn ảnh');
    expect(launchImageLibraryAsync).toHaveBeenCalledTimes(1);
    await act(async () => reading.settle({ text: '你', lines: [] }));
    expect(screen.getByLabelText('Chữ 你')).toBeTruthy();
  });

  it('VoiceOver reads out what happened (iOS has no live region), also what was found', async () => {
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    jest.mocked(recognizeHanzi).mockResolvedValueOnce({ text: 'Hello', lines: [] });
    await show();
    await pickPhoto();
    expect(said).toHaveBeenCalledWith(OCR_TEXT.empty);
    await press('Chọn ảnh');
    expect(said).toHaveBeenLastCalledWith('Nhận được 2 chữ: 你, 好.');
  });

  it('VoiceOver says it again when a retry ends the same way', async () => {
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    request.mockRejectedValue(new NetworkError());
    await show();
    await pickPhoto();
    await press('Tra cứu từ điển');
    await press('Tra cứu từ điển');
    expect(said.mock.calls.filter(([text]) => text === STATE_TEXT.offline)).toHaveLength(2);
  });

  it('says it is looking the word up, not recognizing, while the dictionary answers', async () => {
    const answer = later<Response>();
    request.mockReturnValueOnce(answer.promise);
    await show();
    await pickPhoto();
    await press('Tra cứu từ điển');
    expect(screen.getByText('Đang tra từ điển…')).toBeTruthy();
    expect(screen.queryByText('Đang nhận diện…')).toBeNull();
    await act(async () => answer.settle(ok([word(9, '好')])));
  });

  it('leaving the screen during a lookup opens nothing afterwards', async () => {
    const answer = later<Response>();
    request.mockReturnValueOnce(answer.promise);
    await show();
    await pickPhoto();
    await press('Tra cứu từ điển');
    await act(async () => mockLeaves.forEach((leave) => leave()));
    await act(async () => answer.settle(ok([word(9, '你')])));
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('says so when the dictionary has no such character, or cannot be reached', async () => {
    await show();
    await pickPhoto();
    await press('Chữ 你');
    request.mockResolvedValueOnce(ok([]));
    await press('Tra cứu từ điển');
    expect(screen.getByText(OCR_TEXT.notFound)).toBeTruthy();
    request.mockRejectedValueOnce(new NetworkError());
    await press('Tra cứu từ điển');
    expect(screen.getByText(STATE_TEXT.offline)).toBeTruthy();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('does nothing when the learner closes the picker', async () => {
    jest.mocked(launchImageLibraryAsync).mockResolvedValueOnce({ canceled: true, assets: null } as never);
    await show();
    await pickPhoto();
    expect(recognizeHanzi).not.toHaveBeenCalled();
    expect(screen.getByText(OCR_TEXT.idle)).toBeTruthy();
  });

  it('refuses a photo over 10 MB, and deletes it unread', async () => {
    jest.mocked(launchImageLibraryAsync).mockResolvedValueOnce({ canceled: false, assets: [{ uri: PHOTO, fileSize: 11 * 1024 * 1024 }] } as never);
    await show();
    await pickPhoto();
    expect(recognizeHanzi).not.toHaveBeenCalled();
    expect(deleteOcrPhoto).toHaveBeenCalledWith(PHOTO);
    expect(screen.getByText(OCR_TEXT.tooLarge)).toBeTruthy();
  });

  it.each(OCR_ERROR_CODES)('says in Vietnamese what %s means, and still deletes the photo', async (code) => {
    jest.mocked(recognizeHanzi).mockRejectedValueOnce(new OcrError(code));
    await show();
    await pickPhoto();
    expect(screen.getByText(ocrMessage(code))).toBeTruthy();
    expect(deleteOcrPhoto).toHaveBeenCalledWith(PHOTO);
  });

  it('says so when the photo holds no Chinese character', async () => {
    jest.mocked(recognizeHanzi).mockResolvedValueOnce({ text: '', lines: [] });
    await show();
    await pickPhoto();
    expect(screen.getByText(OCR_TEXT.empty)).toBeTruthy();
  });

  it('"Xóa" takes the results away', async () => {
    await show();
    await pickPhoto();
    await press('Xóa');
    expect(screen.queryByLabelText('Chữ 好')).toBeNull();
    expect(screen.getByText(OCR_TEXT.idle)).toBeTruthy();
  });
});

describe('photos left on the phone', () => {
  it('are swept when the screen opens and when it is left', async () => {
    await show();
    expect(sweepOcrPhotos).toHaveBeenCalledTimes(1);
    await act(async () => mockLeaves.forEach((leave) => leave()));
    expect(sweepOcrPhotos).toHaveBeenCalledTimes(2);
  });
});

describe('the camera', () => {
  it('takes a still photo, reads it and deletes it', async () => {
    await show();
    await press('Chụp ảnh');
    expect(mockCamera.takePictureAsync).toHaveBeenCalledTimes(1);
    expect(recognizeHanzi).toHaveBeenCalledWith(SHOT);
    expect(deleteOcrPhoto).toHaveBeenCalledWith(SHOT);
    expect(screen.getByLabelText('Chữ 你')).toBeTruthy();
  });

  it('says the phone has no camera (the iOS Simulator) instead of reading a blank picture', async () => {
    mockCamera.getAvailableLensesAsync.mockResolvedValueOnce([]);
    await show();
    await press('Chụp ảnh');
    expect(mockCamera.takePictureAsync).not.toHaveBeenCalled();
    expect(screen.getByText(OCR_TEXT.noCamera)).toBeTruthy();
  });

  it('Android: takes the photo; the lens list is an iOS-only call of expo-camera', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    mockCamera.getAvailableLensesAsync.mockRejectedValue(new Error('getAvailableLenses is not a function'));
    await show();
    await press('Chụp ảnh');
    expect(mockCamera.takePictureAsync).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(OCR_TEXT.noCamera)).toBeNull();
    expect(screen.getByLabelText('Chữ 你')).toBeTruthy();
  });

  it('the shutter is disabled while a photo is read', async () => {
    const reading = later<{ text: string; lines: never[] }>();
    jest.mocked(recognizeHanzi).mockReturnValueOnce(reading.promise);
    await show();
    await press('Chụp ảnh');
    expect(screen.getByLabelText('Chụp ảnh')).toBeDisabled();
    await act(async () => reading.settle({ text: '你', lines: [] }));
    expect(screen.getByLabelText('Chụp ảnh')).toBeEnabled();
  });

  it('takes one photo for a double tap', async () => {
    // The second tap comes while the first still waits for the lens list, before any photo is taken.
    const lenses = later<string[]>();
    mockCamera.getAvailableLensesAsync.mockReturnValueOnce(lenses.promise);
    await show();
    await press('Chụp ảnh');
    await press('Chụp ảnh');
    await act(async () => lenses.settle(['builtInWideAngleCamera']));
    expect(mockCamera.takePictureAsync).toHaveBeenCalledTimes(1);
  });

  it('turns the flash on and off', async () => {
    await show();
    expect(screen.getByTestId('camera-view').props.accessibilityHint).toBe('off');
    await press('Đèn flash: tắt');
    expect(screen.getByTestId('camera-view').props.accessibilityHint).toBe('on');
    expect(screen.getByLabelText('Đèn flash: bật')).toBeTruthy();
  });

  it('"Thư viện" opens the picker', async () => {
    await show();
    await press('Thư viện');
    expect(launchImageLibraryAsync).toHaveBeenCalledTimes(1);
  });
});

describe('the camera permission', () => {
  it('iOS: asks the system straight away, its dialog carries the Q441 sentence', async () => {
    jest.mocked(Camera.getCameraPermissionsAsync).mockResolvedValueOnce(held(false, true, 'undetermined') as never);
    await show();
    expect(screen.queryByText('Cho phép dùng camera')).toBeNull();
    expect(Camera.requestCameraPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('camera-view')).toBeTruthy();
  });

  it.each([
    ['never asked', held(false, true, 'undetermined')],
    ['refused once', held(false, true, 'denied')],
  ])('Android, %s: says why in Vietnamese before the system asks', async (_name, now) => {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.mocked(Camera.getCameraPermissionsAsync).mockResolvedValueOnce(now as never);
    await show();
    expect(screen.getByText('Cho phép dùng camera')).toBeTruthy();
    expect(screen.getByText(CAMERA_WHY)).toBeTruthy();
    expect(Camera.requestCameraPermissionsAsync).not.toHaveBeenCalled();
    await press('Tiếp tục');
    expect(Camera.requestCameraPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('camera-view')).toBeTruthy();
  });

  it('Android, "Để sau": asks nothing, and the photo library still works', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.mocked(Camera.getCameraPermissionsAsync).mockResolvedValueOnce(held(false, true, 'undetermined') as never);
    await show();
    await press('Để sau');
    expect(Camera.requestCameraPermissionsAsync).not.toHaveBeenCalled();
    expect(screen.queryByTestId('camera-view')).toBeNull();
    await pickPhoto();
    expect(recognizeHanzi).toHaveBeenCalledWith(PHOTO);
  });

  it('refused for good: no explanation, the dialog opens the Settings', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.mocked(Camera.getCameraPermissionsAsync).mockResolvedValueOnce(held(false, false) as never);
    const settings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    await show();
    expect(screen.queryByText(CAMERA_WHY)).toBeNull();
    expect(screen.getByText('Chưa có quyền dùng camera')).toBeTruthy();
    expect(Camera.requestCameraPermissionsAsync).not.toHaveBeenCalled();
    await press('Mở Cài đặt');
    expect(settings).toHaveBeenCalledTimes(1);
  });

  it('refused for good: the dialog closes when the screen is left, so it does not cover the next screen', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.mocked(Camera.getCameraPermissionsAsync).mockResolvedValueOnce(held(false, false) as never);
    await show();
    expect(screen.getByText('Chưa có quyền dùng camera')).toBeTruthy();
    await act(async () => mockLeaves.forEach((leave) => leave()));
    expect(screen.queryByText('Chưa có quyền dùng camera')).toBeNull();
  });

  it('back from the Settings with the camera allowed: the camera is there, no reopening needed', async () => {
    const listeners: ((state: AppStateStatus) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      listeners.push(listener);
      return { remove: () => undefined };
    });
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.mocked(Camera.getCameraPermissionsAsync).mockResolvedValueOnce(held(false, false) as never);
    await show();
    expect(screen.queryByTestId('camera-view')).toBeNull();
    await act(async () => listeners.forEach((listener) => listener('active')));
    expect(screen.getByTestId('camera-view')).toBeTruthy();
    expect(screen.queryByText('Chưa có quyền dùng camera')).toBeNull();
  });

  it('Android: coming back from the system dialog after "Để sau" does not explain again', async () => {
    const listeners: ((state: AppStateStatus) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      listeners.push(listener);
      return { remove: () => undefined };
    });
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.mocked(Camera.getCameraPermissionsAsync).mockResolvedValue(held(false, true) as never);
    await show();
    await press('Để sau');
    await act(async () => listeners.forEach((listener) => listener('active')));
    expect(screen.queryByText(CAMERA_WHY)).toBeNull();
    // Allowed by hand in the Settings after "Để sau": the camera shows on return.
    jest.mocked(Camera.getCameraPermissionsAsync).mockResolvedValue(held(true, true) as never);
    await act(async () => listeners.forEach((listener) => listener('active')));
    expect(screen.getByTestId('camera-view')).toBeTruthy();
  });

  it('Android: "Tiếp tục" closes the explanation while the system asks, so it cannot ask twice', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.mocked(Camera.getCameraPermissionsAsync).mockResolvedValueOnce(held(false, true) as never);
    const answer = later<ReturnType<typeof held>>();
    jest.mocked(Camera.requestCameraPermissionsAsync).mockReturnValueOnce(answer.promise as never);
    await show();
    await press('Tiếp tục');
    expect(screen.queryByText(CAMERA_WHY)).toBeNull();
    await act(async () => answer.settle(held(true, true)));
    expect(Camera.requestCameraPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('camera-view')).toBeTruthy();
  });

  // M7.5a Z3 (TL review N2): the permission still reads "not yet, can ask" while the system's dialog is up.
  it('Android: "Tiếp tục" does not bring the explanation back while the system asks, and asks once', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.mocked(Camera.getCameraPermissionsAsync).mockResolvedValue(held(false, true) as never);
    const answer = later<ReturnType<typeof held>>();
    jest.mocked(Camera.requestCameraPermissionsAsync).mockReturnValueOnce(answer.promise as never);
    await show();
    await press('Tiếp tục');
    expect(screen.queryByText(CAMERA_WHY)).toBeNull();
    expect(Camera.requestCameraPermissionsAsync).toHaveBeenCalledTimes(1);
    await act(async () => answer.settle(held(true, true)));
    expect(screen.queryByText(CAMERA_WHY)).toBeNull();
    expect(Camera.requestCameraPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('camera-view')).toBeTruthy();
  });
});
