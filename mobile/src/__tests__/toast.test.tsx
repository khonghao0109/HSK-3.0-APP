import { act, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useEffect } from 'react';

import { useToast } from '../ui/toast';

function Probe() {
  const { show, toast } = useToast();
  useEffect(() => show('Hoàn thành bài trước để mở khoá.'), [show]);
  return toast;
}

describe('useToast on a tabbed screen (K4)', () => {
  it('sits above the tab bar and the home indicator, not under them', async () => {
    jest.useFakeTimers();
    const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <Probe />
      </SafeAreaProvider>,
    );
    const style = StyleSheet.flatten(screen.getByRole('alert').props.style);
    // Mockup .toast-region: bottom = tabbar 56 + 1rem, plus the device inset the tab bar adds.
    expect(style.bottom).toBe(106);
    expect(style.zIndex).toBeGreaterThan(0);
    await act(async () => {
      jest.advanceTimersByTime(2400);
    });
    expect(screen.queryByRole('alert')).toBeNull();
    jest.useRealTimers();
  });
});
