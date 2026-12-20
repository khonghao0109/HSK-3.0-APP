import { render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import WelcomeScreen from '../app/welcome';
import { Button } from '../ui/button';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const metrics = { frame: { x: 0, y: 0, width: 440, height: 956 }, insets: { top: 59, left: 0, right: 0, bottom: 34 } };

// Still: otherwise 汉路 goes on being written, on real timers, after the test has ended.
beforeEach(() => void jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true));
afterEach(() => jest.restoreAllMocks());

describe('welcome tagline (K4)', () => {
  it('breaks the line without the stray space HTML would collapse after <br>', async () => {
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <WelcomeScreen />
      </SafeAreaProvider>,
    );
    // A leading space on line 2 rendered as " tiếng Trung" on the iOS Simulator.
    // getByText collapses whitespace, so compare the raw child string.
    expect(screen.getByText(/chinh phục/).props.children).toBe('Con đường chinh phục\ntiếng Trung');
  });
});

describe('Button screen overrides (K4)', () => {
  it('merges style over the variant and applies labelStyle and trailingInset', async () => {
    await render(
      <Button
        label="Bắt đầu học"
        trailing="chevron-right"
        trailingInset={24}
        style={{ minHeight: 75, borderRadius: 14 }}
        labelStyle={{ fontSize: 23 }}
      />,
    );
    const button = StyleSheet.flatten(screen.getByRole('button', { name: 'Bắt đầu học' }).props.style);
    expect(button.minHeight).toBe(75);
    expect(button.borderRadius).toBe(14);
    expect(button.backgroundColor).toBeDefined();
    expect(StyleSheet.flatten(screen.getByText('Bắt đầu học').props.style).fontSize).toBe(23);
    expect(StyleSheet.flatten(screen.getByTestId('button-trailing').props.style).right).toBe(24);
  });

  it('keeps the base sizes when no override is passed', async () => {
    await render(<Button label="Đăng nhập" />);
    const button = StyleSheet.flatten(screen.getByRole('button', { name: 'Đăng nhập' }).props.style);
    expect(button.minHeight).toBe(52);
    expect(button.borderRadius).toBe(12);
    await render(<Button label="Tiếp" trailing="chevron-right" />);
    expect(StyleSheet.flatten(screen.getByTestId('button-trailing').props.style).right).toBe(20);
  });
});

describe('the words of a button beside what it draws at its edges', () => {
  // The spinner or the logo lies over the row at 20 from the edge: at the largest text sizes the words ran under it.
  const words = (name: string) => StyleSheet.flatten(screen.getByText(name).props.style).marginHorizontal;
  it.each([
    ['busy', <Button key="a" label="Học" busy />],
    ['a social logo', <Button key="b" label="Học" variant="social" leading={<View />} />],
    ['a trailing icon', <Button key="c" label="Học" trailing="chevron-right" />],
  ])('%s: they keep clear of it, on both sides so that they stay centred', async (_name, button) => {
    await render(button);
    // The widest is 25.6.
    expect(words('Học')).toBeGreaterThanOrEqual(25.6 + 4);
  });
  it('a plain button, and a small one where they stand in a row, give the words all the room', async () => {
    await render(<Button label="Học" />);
    expect(words('Học')).toBeUndefined();
    await render(<Button size="md" label="Tiếp" busy />);
    expect(words('Tiếp')).toBeUndefined();
  });
});

describe('welcome fits a 440×956 phone without scrolling (M7.7b-UI)', () => {
  it('lets the art run under the status bar and pads the buttons only by the home indicator', async () => {
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <WelcomeScreen />
      </SafeAreaProvider>,
    );
    // Mockup: art 9.7cqw from the top edge, image 158.7cqw, buttons 2.6+17.1+4.9+16.2cqw.
    // 43 + 698 + 180 = 921pt; only the 34pt home indicator is left below at 956pt.
    const root = StyleSheet.flatten(screen.getByTestId('welcome-root').props.style);
    expect(root.paddingTop ?? 0).toBe(0);
    const actions = StyleSheet.flatten(screen.getByLabelText('Bắt đầu').props.style);
    expect(actions.paddingBottom).toBe(34);
  });
});

describe('Button size md is the mockup .btn (M7.7b-UI)', () => {
  it('is 44pt tall with a 15pt label, 12pt radius and the icon inline after the label', async () => {
    await render(<Button size="md" label="Học tiếp" trailing="arrow-right" />);
    const button = StyleSheet.flatten(screen.getByRole('button', { name: 'Học tiếp' }).props.style);
    expect(button).toMatchObject({ minHeight: 44, borderRadius: 12, flexDirection: 'row', gap: 8 });
    expect(StyleSheet.flatten(screen.getByText('Học tiếp').props.style).fontSize).toBe(15);
    expect(StyleSheet.flatten(screen.getByTestId('button-trailing').props.style ?? {}).position).toBeUndefined();
  });
});
