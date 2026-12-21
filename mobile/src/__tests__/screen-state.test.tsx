/**
 * The shared state blocks (M7.7c-F1): iOS VoiceOver reads an `accessible` view as one element, so a
 * button inside such a wrapper cannot take the focus. The message is grouped, the button is not.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LegalLinks } from '../ui/auth-chrome';
import { Button } from '../ui/button';
import { ScreenState, StaleBanner, STATE_TEXT, StateBlock } from '../ui/screen-state';
import { TabBar } from '../ui/tab-bar';
import { TextField } from '../ui/text-field';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));

type Node = ReturnType<typeof screen.getByText>;
/** The nearest ancestor VoiceOver would take as one element, if any. */
const groupOf = (node: Node) => {
  let up = node.parent;
  while (up && up.props.accessible !== true) up = up.parent;
  return up;
};
const retry = () => screen.getByRole('button', { name: 'Thử lại' });
const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
beforeEach(() => say.mockClear());

describe('a state with a way out', () => {
  it.each([
    ['offline', STATE_TEXT.offline],
    ['error', STATE_TEXT.error],
  ] as const)('keeps "Thử lại" its own element on the whole-screen %s state', async (status, message) => {
    const onRetry = jest.fn();
    await render(<ScreenState status={status} onRetry={onRetry} />);
    expect(groupOf(retry())).toBeNull();
    expect(groupOf(screen.getByText(message))?.props.accessibilityRole).toBe('alert');
    // Read out once, by the StateBlock inside: no live region.
    expect(groupOf(screen.getByText(message))?.props.accessibilityLiveRegion).toBeUndefined();
    expect(say.mock.calls).toEqual([[message]]);
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('keeps "Thử lại" its own element on the banner over stale data', async () => {
    await render(<StaleBanner status="offline" onRetry={() => undefined} />);
    expect(groupOf(retry())).toBeNull();
    const message = groupOf(screen.getByText(STATE_TEXT.offline));
    expect(message?.props.accessibilityRole).toBe('alert');
    expect(message?.props.accessibilityLiveRegion).toBeUndefined();
    expect(say.mock.calls).toEqual([[STATE_TEXT.offline]]);
  });

  it('does the same for a warning block with its own action', async () => {
    await render(
      <StateBlock icon="alert-triangle" tone="warn" title="Không tải được" text="Thử lại sau.">
        <Button label="Thử lại" onPress={() => undefined} />
      </StateBlock>,
    );
    expect(groupOf(retry())).toBeNull();
    expect(groupOf(screen.getByText('Không tải được'))?.props.accessibilityRole).toBe('alert');
    expect(groupOf(screen.getByText('Thử lại sau.'))?.props.accessibilityRole).toBe('alert');
    expect(groupOf(screen.getByText('Thử lại sau.'))?.props.accessibilityLiveRegion).toBeUndefined();
    expect(say.mock.calls).toEqual([['Không tải được. Thử lại sau.']]);
  });

  it('does not announce a calm block as an alert', async () => {
    await render(<StateBlock icon="info" text="Sắp có" />);
    expect(groupOf(screen.getByText('Sắp có'))).toBeNull();
    expect(say).not.toHaveBeenCalled();
  });
});

describe('"Thử lại" of the offline block (state-offline.html: a .btn of 44 px, icon then word)', () => {
  it('puts the icon beside the word, not over its first letter', async () => {
    await render(<ScreenState status="offline" onRetry={() => undefined} />);
    const button = retry();
    expect(StyleSheet.flatten(button.props.style)).toMatchObject({ flexDirection: 'row', gap: 8, minHeight: 44, paddingHorizontal: 20 });
    const [icon] = button.children as Node[];
    expect(StyleSheet.flatten(icon!.props.style)?.position).not.toBe('absolute');
  });
});

describe('UI-UP 4a', () => {
  it.each(['offline', 'error'] as const)('centres the whole-screen %s state (MB-25)', async (status) => {
    await render(<ScreenState status={status} onRetry={() => undefined} />);
    const style = StyleSheet.flatten(screen.getByTestId('screen-state').props.style);
    expect(style.justifyContent).toBe('center');
    expect(style.minHeight).toBeGreaterThan(300);
  });

  it('keeps its own height inside a card', async () => {
    await render(<ScreenState compact status="offline" onRetry={() => undefined} />);
    expect(StyleSheet.flatten(screen.getByTestId('screen-state').props.style)?.minHeight).toBeUndefined();
  });

  it('focusing a field does not change its own border, so the text does not move (MB-19)', async () => {
    await render(<TextField label="Email" icon="mail" />);
    const input = screen.getByLabelText('Email');
    const before = StyleSheet.flatten(input.props.style);
    await fireEvent(input, 'focus');
    expect(StyleSheet.flatten(screen.getByLabelText('Email').props.style)).toEqual(before);
    expect(StyleSheet.flatten(screen.getByTestId('Email-focus').props.style).borderWidth).toBe(3);
    await fireEvent(input, 'blur');
    expect(screen.queryByTestId('Email-focus')).toBeNull();
    expect(before).toMatchObject({ minHeight: 52, fontFamily: 'Inter_400Regular', borderColor: '#6b7f79' });
  });

  it('keeps each tab label on one line at the largest text size (MB-08)', async () => {
    await render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, right: 0, bottom: 0, left: 0 } }}>
        <TabBar current="home" />
      </SafeAreaProvider>,
    );
    expect(screen.getByText('Trang chủ').props).toMatchObject({ numberOfLines: 1, maxFontSizeMultiplier: 1.3 });
  });

  it('opens the legal screens from the sign-in note (MB-02)', async () => {
    await render(<LegalLinks />);
    await fireEvent.press(screen.getByRole('link', { name: 'Điều khoản sử dụng' }));
    expect(router.push).toHaveBeenLastCalledWith('/terms');
    await fireEvent.press(screen.getByRole('link', { name: 'Chính sách bảo mật' }));
    expect(router.push).toHaveBeenLastCalledWith('/privacy');
  });
});
