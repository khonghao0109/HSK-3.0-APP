/** Quyền riêng tư (M7.5b B2): the web's `/privacy` below 1024px, for everyone (Q444); word for word: privacy-notes-web.test.js. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import PrivacyScreen from '../app/privacy';
import { PRIVACY_AI_NOTES, PRIVACY_CAMERA_NOTES, PRIVACY_FEATURES_LEAD } from '../privacy/privacy-notes';

jest.mock('expo-router', () => ({ router: { back: jest.fn(), canGoBack: jest.fn(() => true), replace: jest.fn() } }));

afterEach(() => jest.restoreAllMocks());

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };
const show = () =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <PrivacyScreen />
    </SafeAreaProvider>,
  );

describe('the screen', () => {
  it('shows the lead and both sections to everyone, asking the server nothing (Q444)', async () => {
    const fetched = jest.spyOn(globalThis, 'fetch');
    await show();
    expect(screen.getAllByRole('header').map((header) => header.props.children)).toEqual([
      'Bảo mật',
      'Chính sách bảo mật',
      'Các tính năng xử lý dữ liệu',
      'Trợ lý AI',
      'Tra từ bằng camera',
    ]);
    expect(screen.getByText(PRIVACY_FEATURES_LEAD)).toBeTruthy();
    for (const sentence of [...PRIVACY_AI_NOTES.items, ...PRIVACY_CAMERA_NOTES.items]) expect(screen.getByText(sentence)).toBeTruthy();
    expect(screen.queryByText('Nội dung đang được cập nhật.')).toBeNull();
    expect(fetched).not.toHaveBeenCalled();
  });

  it('reads each sentence without its bullet', async () => {
    await show();
    const sentence = screen.getByText(PRIVACY_CAMERA_NOTES.items[3]);
    expect(sentence.props.accessibilityElementsHidden).toBeUndefined();
    // Hidden from screen readers, so only found with includeHiddenElements; without it the list is empty.
    expect(screen.queryAllByText('•')).toHaveLength(0);
    const bullets = screen.getAllByText('•', { includeHiddenElements: true });
    expect(bullets).toHaveLength(PRIVACY_AI_NOTES.items.length + PRIVACY_CAMERA_NOTES.items.length);
    for (const bullet of bullets) {
      expect(bullet.props.accessibilityElementsHidden).toBe(true); // iOS
      expect(bullet.props.importantForAccessibility).toBe('no'); // Android
    }
  });

  it('goes back', async () => {
    await show();
    await act(async () => void fireEvent.press(screen.getByLabelText('Quay lại')));
    expect(jest.mocked(router.back)).toHaveBeenCalledTimes(1);
  });
});
