/** Motion of Q423, Q430, Q431 (MB-32…MB-34): it runs, and with reduced motion nothing does. */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Animated, Platform, StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useEffect } from 'react';

import type { ReviewItem } from '../api/review-contract';
import { VocabularySummary } from '../ui/vocabulary-result';
import { CelebrationDots, Medal } from '../ui/celebration';
import { Matching } from '../ui/exercise-bodies';
import { FadeModal } from '../ui/fade-modal';
import { FeedbackCard } from '../ui/feedback-card';
import { PracticeSheet } from '../ui/practice-sheet';
import { ProgressBar } from '../ui/progress';
import { ReviewCard } from '../ui/review-card';
import { ReviewSummaryScreen } from '../ui/review-summary';
import { useToast } from '../ui/toast';
import { useEntrance, useFollow } from '../ui/use-motion';
import { useReducedMotion } from '../ui/use-reduced-motion';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-audio', () => ({ useAudioPlayer: () => ({}), useAudioPlayerStatus: () => ({}), setAudioModeAsync: jest.fn() }));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };
const inApp = (ui: React.ReactNode) => <SafeAreaProvider initialMetrics={metrics}>{ui}</SafeAreaProvider>;
let timing: jest.SpyInstance;
let changed: ((reduced: boolean) => void)[];

/** Mounts with the phone's setting already known, as the root layout makes it. */
async function phone(reduced: boolean) {
  changed = [];
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reduced);
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation((name: string, listener: unknown) => {
    if (name === 'reduceMotionChanged') changed.push(listener as (value: boolean) => void);
    return { remove: () => undefined } as ReturnType<typeof AccessibilityInfo.addEventListener>;
  });
  await renderHook(() => useReducedMotion());
  await act(async () => undefined);
  timing = jest.spyOn(Animated, 'timing');
}
afterEach(() => jest.restoreAllMocks());
const flat = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
const native = () => timing.mock.calls.every(([, config]) => (config as { useNativeDriver: boolean }).useNativeDriver === true);

function Toasting() {
  const { show, toast } = useToast();
  useEffect(() => show('Đã lưu.'), [show]);
  return toast;
}
const due = { state: 'review', dueAt: '2026-12-17T00:00:00.000Z', intervalDays: 1 };
const item = (cardId: number): ReviewItem => ({
  cardId,
  word: { id: cardId, hanzi: '你好', pinyin: 'ni3 hao3', pinyinTone: 'nǐ hǎo', example: null, meanings: [{ order: 1, en: null, vi: 'xin chào' }], audio: null },
  preview: { again: due, hard: due, good: due, easy: due },
});
const summary = { again: 0, hard: 0, good: 2, easy: 0, remembered: 2, forgot: 0, retentionPercent: 100, totalDurationMs: 60_000 };

const dotBox = () => screen.queryByTestId('celebration-dots', { includeHiddenElements: true });

const ENTRANCES: [string, () => React.ReactNode][] = [
  ['the toast', () => inApp(<Toasting />)],
  ['a right verdict', () => <FeedbackCard tone="right" title="Chính xác" />],
  ['a wrong verdict', () => <FeedbackCard tone="wrong" title="Chưa đúng" />],
  ['the lesson medal', () => <Medal><Text>92%</Text></Medal>],
  ['the dots', () => <CelebrationDots />],
  ['the vocabulary score', () => <VocabularySummary score={83} words={[]} results={{}} />],
  ['the review summary', () => inApp(<ReviewSummaryScreen summary={summary} forgotten={[]} onBack={jest.fn()} onRetry={null} />)],
];

describe('entrances', () => {
  it.each(ENTRANCES)('%s moves, on the native driver', async (_name, ui) => {
    await phone(false);
    await render(<>{ui()}</>);
    expect(timing).toHaveBeenCalled();
    expect(native()).toBe(true);
  });

  it.each(ENTRANCES)('%s does not move when the phone asks for less motion', async (_name, ui) => {
    await phone(true);
    await render(<>{ui()}</>);
    expect(timing).not.toHaveBeenCalled();
  });

  it('shows the final state with reduced motion', async () => {
    await phone(true);
    await render(<FeedbackCard tone="wrong" title="Chưa đúng" />);
    expect(flat(screen.getByTestId('feedback-card'))).toMatchObject({ opacity: 1, transform: [{ translateY: 0 }, { translateX: 0 }] });
  });
});

describe('the curve (Q551)', () => {
  /** cubic-bezier(0.16, 1, 0.3, 1), the web's `--lp-ease`, at a quarter and at half of the time. */
  const isWebCurve = () => {
    const { easing } = timing.mock.calls[0][1] as { easing: (at: number) => number };
    expect(easing(0.25)).toBeCloseTo(0.8256, 3);
    expect(easing(0.5)).toBeCloseTo(0.9718, 3);
  };

  it('is the one of the web when something appears', async () => {
    await phone(false);
    await renderHook(() => useEntrance({ duration: 300 }));
    isWebCurve();
  });

  it('is the one of the web when something follows a value', async () => {
    await phone(false);
    const { rerender } = await renderHook(({ to }: { to: number }) => useFollow(to, { duration: 300 }), { initialProps: { to: 0 } });
    await rerender({ to: 1 });
    isWebCurve();
  });

  it.each([
    ['the medal', () => <Medal><Text>92%</Text></Medal>],
    ['the dots', () => <CelebrationDots />],
  ])('is the one of the web for %s', async (_name, ui) => {
    await phone(false);
    await render(ui());
    isWebCurve();
  });
});

describe('the verdict', () => {
  const shakes = () => timing.mock.calls.filter(([, config]) => Math.abs((config as { toValue: number }).toValue) === 4).length;

  it.each([
    ['right', true, false],
    ['wrong', false, true],
    ['neutral', false, false],
  ] as const)('%s: the icon pops %s, the card shakes %s', async (tone, pops, shaken) => {
    await phone(false);
    await render(<FeedbackCard tone={tone} title="t" />);
    expect(shakes() > 0).toBe(shaken);
    const icon = flat(screen.getByTestId('feedback-icon'));
    expect(icon?.transform !== undefined).toBe(pops);
  });

  it('does not shake again when reduced motion is turned off later', async () => {
    await phone(true);
    await render(<FeedbackCard tone="wrong" title="t" />);
    await act(async () => changed.forEach((listener) => listener(false)));
    expect(shakes()).toBe(0);
  });

  it('shakes the two cells of a wrong pair only', async () => {
    await phone(false);
    const pairs = [
      { id: 'a', left: '你好', right: 'xin chào' },
      { id: 'b', left: '学习', right: 'học tập' },
    ];
    await render(<Matching pairs={pairs} rightOrder={['a', 'b']} moves={[]} locked={false} onMove={jest.fn()} />);
    await act(async () => void fireEvent.press(screen.getByRole('button', { name: '你好' })));
    await act(async () => void fireEvent.press(screen.getByRole('button', { name: 'xin chào' })));
    expect(shakes()).toBe(0);
    await act(async () => void fireEvent.press(screen.getByRole('button', { name: '你好' })));
    await act(async () => void fireEvent.press(screen.getByRole('button', { name: 'học tập' })));
    expect(shakes()).toBeGreaterThan(0);
  });
});

describe('the celebration (Q430)', () => {
  it('lasts at most 900 ms, once, with 12 dots nobody can press or hear', async () => {
    await phone(false);
    const loop = jest.spyOn(Animated, 'loop');
    await render(
      <Medal>
        <Text>92%</Text>
        <CelebrationDots />
      </Medal>,
    );
    const ends = timing.mock.calls.map(([, config]) => (config as { duration: number; delay?: number }).duration + ((config as { delay?: number }).delay ?? 0));
    expect(Math.max(...ends)).toBeLessThanOrEqual(900);
    expect(loop).not.toHaveBeenCalled();
    const dots = dotBox();
    expect(dots?.children).toHaveLength(12);
    // On the mint canvas a pale dot is lost (Q551).
    for (const dot of (dots?.children ?? []) as { props: { style?: unknown } }[]) expect(['#19b394', '#0ea286', '#028e6a', '#d4502b']).toContain(flat(dot).backgroundColor);
    expect(dots?.props).toMatchObject({ pointerEvents: 'none', importantForAccessibility: 'no-hide-descendants', accessibilityElementsHidden: true });
  });

  it.each([
    ['with reduced motion', true, true],
    ['before the unit is saved', false, false],
  ])('draws no dot %s, and keeps the same box so that nothing shifts', async (_name, reduced, play) => {
    await phone(reduced);
    await render(<CelebrationDots play={play} />);
    expect(dotBox()?.children).toHaveLength(0);
    expect(timing).not.toHaveBeenCalled();
  });

  it('does not fly again, or late, when the setting changes on a screen left open', async () => {
    await phone(false);
    await render(<CelebrationDots />);
    expect(dotBox()?.children).toHaveLength(12);
    for (const reduced of [true, false]) {
      await act(async () => changed.forEach((listener) => listener(reduced)));
      expect(dotBox()?.children).toHaveLength(0);
    }
  });

  it('only fades the review summary in: nothing in it moves or grows', async () => {
    await phone(false);
    await render(inApp(<ReviewSummaryScreen summary={summary} forgotten={[]} onBack={jest.fn()} onRetry={null} />));
    expect(timing).toHaveBeenCalledTimes(1);
    const all = flat(screen.getByTestId('review-summary'));
    expect(all).toHaveProperty('opacity');
    expect(all).not.toHaveProperty('transform');
  });

  it('keeps the review summary without dots (Q394)', async () => {
    await phone(false);
    await render(inApp(<ReviewSummaryScreen summary={summary} forgotten={[]} onBack={jest.fn()} onRetry={null} />));
    expect(dotBox()).toBeNull();
  });
});

it('keeps the score card under the dots on Android: no elevation', async () => {
  await render(<VocabularySummary score={83} words={[]} results={{}} />);
  expect(flat(screen.getByLabelText('Trả lời đúng 83%')).elevation).toBe(0);
});

describe('the progress bar', () => {
  const fill = () => flat(screen.getByTestId('progress-fill', { includeHiddenElements: true }));

  it('is drawn at its value, then slides to the next one without touching the layout', async () => {
    await phone(false);
    const { rerender } = await render(<ProgressBar label="p" value={20} />);
    expect(timing).not.toHaveBeenCalled();
    expect(fill()).toMatchObject({ width: '100%', transformOrigin: 'left', transform: [{ scaleX: 0.2 }] });
    await rerender(<ProgressBar label="p" value={60} />);
    expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 0.6, useNativeDriver: true }));
  });

  it('jumps to the next value with reduced motion', async () => {
    await phone(true);
    const { rerender } = await render(<ProgressBar label="p" value={20} />);
    await rerender(<ProgressBar label="p" value={60} />);
    expect(timing).not.toHaveBeenCalled();
    expect(fill()).toMatchObject({ transform: [{ scaleX: 0.6 }] });
  });
});

describe('the flashcard turns over (Q431)', () => {
  it.each([
    [false, 'turns'],
    [true, 'changes face at once'],
  ])('reduced motion %s: it %s', async (reduced) => {
    await phone(reduced);
    const { rerender } = await render(<ReviewCard item={item(1)} flipped={false} onFlip={jest.fn()} />);
    expect(timing).not.toHaveBeenCalled();
    await rerender(<ReviewCard item={item(1)} flipped onFlip={jest.fn()} />);
    if (reduced) expect(timing).not.toHaveBeenCalled();
    else expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 1, duration: 300, useNativeDriver: true }));
    expect(screen.getByTestId('review-back')).toBeTruthy();
    const turn = flat(screen.getByTestId('review-turn'))?.transform;
    expect(turn).toEqual(reduced ? undefined : [{ perspective: 1200 }, { rotateY: expect.stringMatching(/deg$/) }]);
    expect(screen.queryByTestId('review-front')).toBeNull();
    // Still: the face is drawn plainly. A jump through an Animated value left it invisible on iOS.
    if (reduced) expect(flat(screen.getByTestId('review-back')).opacity).toBeUndefined();
    timing.mockClear();
    // The next card comes face up, it does not turn back (that would show the answer turning away).
    await rerender(<ReviewCard item={item(2)} flipped={false} onFlip={jest.fn()} />);
    expect(timing).not.toHaveBeenCalled();
    expect(flat(screen.getByTestId('review-front')).opacity).toBe(reduced ? undefined : 1);
  });

  it.each(['ios', 'android'] as const)('says the answer on %s when it turns up', async (os) => {
    jest.replaceProperty(Platform, 'OS', os);
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockClear();
    await phone(false);
    const { rerender } = await render(<ReviewCard item={item(1)} flipped={false} onFlip={jest.fn()} />);
    expect(said).not.toHaveBeenCalled();
    await rerender(<ReviewCard item={item(1)} flipped onFlip={jest.fn()} />);
    expect(said).toHaveBeenCalledWith('xin chào. 你好, nǐhǎo');
  });

  it('never gives the hidden face to a screen reader', async () => {
    await phone(false);
    await render(<ReviewCard item={item(1)} flipped={false} onFlip={jest.fn()} />);
    expect(screen.queryByText('xin chào')).toBeNull();
  });
});

describe('the recording pulse (MB-33)', () => {
  const sheet = (
    <PracticeSheet state="recording" elapsedMs={0} seconds={10} hanzi="你好" pinyin={null} onStop={jest.fn()} onAgain={jest.fn()} onModel={null} onMine={jest.fn()} onSkip={jest.fn()} />
  );

  it('stops when reduced motion is turned on while recording', async () => {
    await phone(false);
    const stop = jest.fn();
    const loop = jest.spyOn(Animated, 'loop').mockReturnValue({ start: jest.fn(), stop, reset: jest.fn() });
    await render(sheet);
    expect(loop).toHaveBeenCalledTimes(1);
    expect(stop).not.toHaveBeenCalled();
    await act(async () => changed.forEach((listener) => listener(true)));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(loop).toHaveBeenCalledTimes(1);
  });

  it('never starts with reduced motion', async () => {
    await phone(true);
    const loop = jest.spyOn(Animated, 'loop');
    await render(sheet);
    expect(loop).not.toHaveBeenCalled();
  });
});

describe('dialogs (MB-34)', () => {
  it.each([
    [false, 'fade'],
    [true, 'none'],
  ])('reduced motion %s: animationType %s', async (reduced, type) => {
    await phone(reduced);
    await render(
      <FadeModal testID="m" visible>
        <Text>Hộp thoại</Text>
      </FadeModal>,
    );
    expect(screen.getByTestId('m').props).toMatchObject({ animationType: type, transparent: true });
  });
});
