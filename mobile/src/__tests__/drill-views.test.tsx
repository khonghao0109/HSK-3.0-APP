/** One drill on its own: the fill-blank grading and the room its labels need (M7.7b Pha 2c review). */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet } from 'react-native';

import type { DrillStep } from '../learn/vocabulary-drills';
import { DrillView } from '../ui/drill-steps';

jest.mock('expo-audio', () => ({ useAudioPlayer: () => ({}), useAudioPlayerStatus: () => ({}), setAudioModeAsync: jest.fn() }));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));

const FILL: DrillStep = {
  kind: 'fill',
  sentence: '周末我去超市。',
  before: '',
  after: '我去超市。',
  vi: 'Cuối tuần tôi đi siêu thị.',
  options: [
    { hanzi: '打算', pinyin: 'dǎsuàn' },
    { hanzi: '周末', pinyin: 'zhōumò' },
    { hanzi: '喜欢', pinyin: 'xǐhuan' },
  ],
  answer: 1,
};

async function show(onNext = jest.fn()) {
  await render(<DrillView step={FILL} place={2} count={3} headingRef={() => undefined} onNext={onNext} />);
  return onNext;
}
const press = (label: string) => act(async () => void fireEvent.press(screen.getByLabelText(label)));
const radio = (name: RegExp) => screen.getByRole('radio', { name });

describe('fill-blank drill', () => {
  it('shows no answer before a pick', async () => {
    await show();
    expect(screen.getByLabelText(' chỗ trống 我去超市。')).toBeTruthy();
    expect(screen.queryByTestId('feedback-card')).toBeNull();
    expect(screen.queryByLabelText(/đúng|sai/)).toBeNull();
    for (const option of screen.getAllByRole('radio')) expect(option.props.accessibilityState).toMatchObject({ checked: false, disabled: false });
  });

  it('marks a wrong pick and the right word, takes one pick only, then goes on', async () => {
    const onNext = await show();
    await press('打算 dǎsuàn');
    expect(radio(/^打算 dǎsuàn, sai$/).props.accessibilityState).toMatchObject({ checked: true, disabled: true });
    expect(radio(/^周末 zhōumò, đáp án đúng$/).props.accessibilityState).toMatchObject({ checked: false, disabled: true });
    expect(screen.getByText('Chưa đúng')).toBeTruthy();
    expect(screen.getByText('Câu đúng: 周末我去超市。')).toBeTruthy();
    await press('喜欢 xǐhuan');
    expect(radio(/^喜欢 xǐhuan$/).props.accessibilityState).toMatchObject({ checked: false });
    await press('Tiếp tục');
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('marks a right pick', async () => {
    await show();
    await press('周末 zhōumò');
    expect(radio(/^周末 zhōumò, đúng$/)).toBeTruthy();
    expect(screen.getByText('Chính xác')).toBeTruthy();
    expect(screen.getByLabelText('周末我去超市。')).toBeTruthy();
  });

  it('draws the verdict as the web unit does (.g-fb): x in a circle, 16 pt box', async () => {
    await show();
    await press('打算 dǎsuàn');
    expect(screen.getAllByTestId('icon-x-circle', { includeHiddenElements: true }).length).toBe(2);
    expect(StyleSheet.flatten(screen.getByTestId('feedback-card').props.style)).toMatchObject({ padding: 16, borderRadius: 16, borderColor: '#f6c9c4' });
    expect(StyleSheet.flatten(screen.getByText('Chưa đúng').props.style)).toMatchObject({ fontSize: 18, color: '#9b2a22' });
  });

  // Be Vietnam Pro: a 13 pt line box cut the upper tone mark of "ĐIỀN CHỖ TRỐNG" on iOS.
  it('shows the label as written, with room for stacked tone marks (Q435)', async () => {
    await show();
    const style = StyleSheet.flatten(screen.getByText('Ôn tập 2/3 · Điền chỗ trống').props.style);
    expect(style.textTransform).toBeUndefined();
    expect(style.lineHeight / style.fontSize).toBeGreaterThanOrEqual(1.6);
  });
});

describe('match drill', () => {
  const MATCH: DrillStep = {
    kind: 'match',
    pairs: [
      { id: 'a', left: '家', right: 'nhà' },
      { id: 'b', left: '爸爸', right: 'bố' },
    ],
    rightOrder: ['b', 'a'],
  };

  it('says the verdict with the last pair, once', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    try {
      await render(<DrillView step={MATCH} place={1} count={3} headingRef={() => undefined} onNext={jest.fn()} />);
      await press('家');
      await press('bố');
      await act(async () => void jest.advanceTimersByTime(700));
      for (const [left, right] of [['家', 'nhà'], ['爸爸', 'bố']]) {
        await press(left);
        await press(right);
      }
      expect(screen.getByText('Hoàn thành · Sai 1 lần')).toBeTruthy();
      expect(said).toHaveBeenLastCalledWith('Đúng: 爸爸 là bố. Đã ghép xong cả 2 cặp. Hoàn thành · Sai 1 lần.');
      expect(said.mock.calls.filter(([text]) => text.includes('Hoàn thành'))).toHaveLength(1);
    } finally {
      said.mockRestore();
      jest.useRealTimers();
    }
  });
});
