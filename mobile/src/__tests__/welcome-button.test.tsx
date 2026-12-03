import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import WelcomeScreen from '../app/welcome';
import { Button } from '../ui/button';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const metrics = { frame: { x: 0, y: 0, width: 440, height: 956 }, insets: { top: 59, left: 0, right: 0, bottom: 34 } };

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
    expect(button.minHeight).toBe(50);
    expect(button.borderRadius).toBe(10);
    await render(<Button label="Tiếp" trailing="chevron-right" />);
    expect(StyleSheet.flatten(screen.getByTestId('button-trailing').props.style).right).toBe(20);
  });
});
