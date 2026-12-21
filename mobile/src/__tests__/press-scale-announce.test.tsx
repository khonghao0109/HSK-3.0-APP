/** TalkBack reads nothing after a double tap flips a choice (M-P6): PressScale announces the new state on Android. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { AccessibilityInfo, Platform, Text } from 'react-native';

import { PressScale } from '../ui/press-scale';

function Choice({ role, lockOnPress = false }: { role: 'radio' | 'checkbox'; lockOnPress?: boolean }) {
  const [checked, setChecked] = useState(false);
  const [locked, setLocked] = useState(false);
  return (
    <PressScale
      testID="choice"
      accessibilityRole={role}
      accessibilityState={{ checked, disabled: locked }}
      onPress={() => {
        setChecked((value) => (role === 'radio' ? true : !value));
        if (lockOnPress) setLocked(true);
      }}
    >
      <Text>Lựa chọn</Text>
    </PressScale>
  );
}

const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
const os = Platform.OS;
afterEach(() => {
  announce.mockClear();
  Platform.OS = os;
});

describe('PressScale state announcement', () => {
  it('announces a checkbox turning on and off on Android', async () => {
    Platform.OS = 'android';
    await render(<Choice role="checkbox" />);
    await fireEvent.press(screen.getByTestId('choice'));
    expect(announce).toHaveBeenLastCalledWith('Đã chọn');
    await fireEvent.press(screen.getByTestId('choice'));
    expect(announce).toHaveBeenLastCalledWith('Đã bỏ chọn');
    expect(announce).toHaveBeenCalledTimes(2);
  });

  it('announces a radio once when it becomes picked', async () => {
    Platform.OS = 'android';
    await render(<Choice role="radio" />);
    await fireEvent.press(screen.getByTestId('choice'));
    await fireEvent.press(screen.getByTestId('choice'));
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('Đã chọn');
  });

  it('stays quiet when the press also locks the choice, since the verdict speaks', async () => {
    Platform.OS = 'android';
    await render(<Choice role="radio" lockOnPress />);
    await fireEvent.press(screen.getByTestId('choice'));
    expect(announce).not.toHaveBeenCalled();
  });

  it('stays quiet on iOS, where VoiceOver reads the new state itself', async () => {
    Platform.OS = 'ios';
    await render(<Choice role="checkbox" />);
    await fireEvent.press(screen.getByTestId('choice'));
    expect(announce).not.toHaveBeenCalled();
  });

  it('stays quiet when the state changes without a press', async () => {
    Platform.OS = 'android';
    const { rerender } = await render(<PressScale testID="c" accessibilityRole="checkbox" accessibilityState={{ checked: false }} />);
    await rerender(<PressScale testID="c" accessibilityRole="checkbox" accessibilityState={{ checked: true }} />);
    expect(announce).not.toHaveBeenCalled();
  });

  it('forgets a press that changed nothing, so a later change from code stays quiet (review M-P6)', async () => {
    Platform.OS = 'android';
    const now = jest.spyOn(Date, 'now').mockReturnValue(10_000);
    try {
      const { rerender } = await render(<PressScale testID="c" accessibilityRole="checkbox" accessibilityState={{ checked: true }} onPress={() => undefined} />);
      await fireEvent.press(screen.getByTestId('c'));
      now.mockReturnValue(15_000);
      await rerender(<PressScale testID="c" accessibilityRole="checkbox" accessibilityState={{ checked: false }} onPress={() => undefined} />);
      expect(announce).not.toHaveBeenCalled();
    } finally {
      now.mockRestore();
    }
  });
});
