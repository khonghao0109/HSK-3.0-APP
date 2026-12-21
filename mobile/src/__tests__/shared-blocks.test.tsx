/** The shared blocks on the mint canvas (M-F2b; Q549, Q551): what moves, and what a still phone shows instead. */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { useEffect, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ErrorAlert } from '../ui/alert';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { DoneButton, DoneScreen } from '../ui/done-screen';
import { ReportText } from '../ui/report-dialog';
import { Rise } from '../ui/rise';
import { ScreenState, StaleBanner, StateBlock } from '../ui/screen-state';
import { TextField } from '../ui/text-field';
import { useToast } from '../ui/toast';
import { useReducedMotion } from '../ui/use-reduced-motion';

const mockAsked: (string | undefined)[] = [];
jest.mock('expo-status-bar', () => ({
  StatusBar: ({ style }: { style?: string }) => {
    mockAsked.push(style);
    return null;
  },
}));

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };
const show = (ui: ReactNode) => render(<SafeAreaProvider initialMetrics={metrics}>{ui}</SafeAreaProvider>);
const flat = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
let timing: jest.SpyInstance;
let loop: jest.SpyInstance;
const timings = () => timing.mock.calls.map(([, config]) => config as { toValue: number; duration: number; delay?: number; useNativeDriver: boolean });

/** The phone's setting already known, as the root layout makes it. */
async function phone(reduced: boolean) {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reduced);
  await renderHook(() => useReducedMotion());
  await act(async () => undefined);
  timing = jest.spyOn(Animated, 'timing');
  loop = jest.spyOn(Animated, 'loop').mockReturnValue({ start: jest.fn(), stop: jest.fn(), reset: jest.fn() });
}
beforeEach(() => (mockAsked.length = 0));
afterEach(() => jest.restoreAllMocks());

describe('a button held down', () => {
  const buttons: [string, ReactNode][] = [
    ['Button', <Button key="b" label="Học" onPress={jest.fn()} />],
    ['DoneButton', <DoneButton key="d" label="Học" onPress={jest.fn()} />],
  ];
  const held = () => screen.getByRole('button', { name: 'Học' });

  it.each(buttons)('%s shrinks, then comes back', async (_name, button) => {
    await phone(false);
    await show(button);
    expect(timing).not.toHaveBeenCalled();
    await fireEvent(held(), 'pressIn');
    expect(timings()).toEqual([expect.objectContaining({ toValue: 0.97, duration: 150, useNativeDriver: true })]);
    await fireEvent(held(), 'pressOut');
    expect(timings().at(-1)).toMatchObject({ toValue: 1 });
  });

  it.each(buttons)('%s dims instead on a phone that asks for less motion', async (_name, button) => {
    await phone(true);
    await show(button);
    await fireEvent(held(), 'pressIn');
    expect(timing).not.toHaveBeenCalled();
    expect(flat(held())).toMatchObject({ opacity: 0.85 });
    expect(flat(held()).transform).toBeUndefined();
    await fireEvent(held(), 'pressOut');
    expect(flat(held()).opacity).toBeUndefined();
  });

  it('still tells its own handlers', async () => {
    await phone(false);
    const onPressIn = jest.fn();
    await show(<Button label="Học" onPressIn={onPressIn} />);
    await fireEvent(held(), 'pressIn');
    expect(onPressIn).toHaveBeenCalledTimes(1);
  });
});

function Toasting() {
  const { show: say, toast } = useToast();
  useEffect(() => say('Đã lưu.'), [say]);
  return toast;
}

describe('what comes in', () => {
  const blocks: [string, ReactNode][] = [
    ['the toast', <Toasting key="t" />],
    ['an error alert', <ErrorAlert key="a" message="Sai mật khẩu." />],
    ['the stale banner', <StaleBanner key="s" status="offline" onRetry={jest.fn()} />],
    ['a state block', <StateBlock key="b" icon="info" text="Chưa có bài" />],
    ['a dialog', <Dialog key="d" open title="Hỏi" testID="d" onClose={jest.fn()}><Text>x</Text></Dialog>],
  ];

  it.each(blocks)('%s rises within 200 ms, as a focus screen allows', async (_name, ui) => {
    await phone(false);
    await show(ui);
    expect(timings()).toEqual([expect.objectContaining({ toValue: 1, duration: 200, delay: 0, useNativeDriver: true })]);
  });

  it.each(blocks)('%s is simply there with reduced motion', async (_name, ui) => {
    await phone(true);
    await show(ui);
    expect(timing).not.toHaveBeenCalled();
  });

  it('comes one after the other by `index`, and never from a full 0, which iOS hides from VoiceOver', async () => {
    await phone(false);
    await show([0, 1, 2].map((index) => <Rise key={index} index={index} testID={`r${index}`} />));
    // Android would draw the shadow of a card inside in full while the card is still faint.
    expect(screen.getByTestId('r0').props.needsOffscreenAlphaCompositing).toBe(true);
    expect(timings().map(({ delay }) => delay)).toEqual([0, 60, 120]);
    expect(flat(screen.getByTestId('r0')).opacity).toBeGreaterThan(0.01);
  });
});

describe('the loading skeleton', () => {
  it.each([
    [false, 1],
    [true, 0],
  ])('reduced motion %s: it breathes %s time(s)', async (reduced, times) => {
    await phone(reduced);
    await show(<ScreenState status="loading" onRetry={jest.fn()} />);
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(loop).toHaveBeenCalledTimes(times);
  });
});

describe('a field with the focus', () => {
  const fields: [string, ReactNode, string][] = [
    ['TextField', <TextField key="f" label="Email" icon="mail" />, '#028e6a'],
    ['an invalid TextField', <TextField key="i" label="Email" icon="mail" invalid />, '#e0453a'],
    ['the text of a report', <ReportText key="r" label="Email" value="" onChange={jest.fn()} />, '#028e6a'],
  ];

  it.each(fields)('%s gets a ring of 3 (Q12) and a halo around it, which nobody can touch', async (_name, field, ring) => {
    await phone(false);
    await show(field);
    expect(screen.queryByTestId('Email-focus')).toBeNull();
    await fireEvent(screen.getByLabelText('Email'), 'focus');
    const halo = screen.getByTestId('Email-focus');
    expect(flat(halo)).toMatchObject({ position: 'absolute', top: -3, right: -3, bottom: -3, left: -3, borderWidth: 3 });
    // Inside the halo's border: exactly over the field.
    expect(flat(screen.getByTestId('Email-focus-ring'))).toMatchObject({ flex: 1, borderWidth: 3, borderColor: ring });
    expect(halo.props.pointerEvents).toBe('none');
    await fireEvent(screen.getByLabelText('Email'), 'blur');
    expect(screen.queryByTestId('Email-focus')).toBeNull();
  });
});

describe('no navy fills left (Q551)', () => {
  it('the toast is a light card with navy words', async () => {
    await phone(true);
    await show(<Toasting />);
    expect(flat(screen.getByRole('alert'))).toMatchObject({ backgroundColor: '#ffffff', borderWidth: 1 });
    expect(flat(screen.getByText('Đã lưu.')).color).toBe('#0b1c46');
  });

  it('the finished screen is the mint canvas, under dark status bar icons', async () => {
    await phone(true);
    await show(<DoneScreen><Text>xong</Text></DoneScreen>);
    expect(flat(screen.getByTestId('done-screen'))).toMatchObject({ backgroundColor: '#f7fcfa' });
    expect(mockAsked.at(-1)).toBe('auto');
  });
});
