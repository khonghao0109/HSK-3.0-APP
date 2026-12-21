/** The body of one exam question (M7.7c Pha E; web exam-take answer block, spec-gaps C10 and C11). */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef, type ComponentProps, type ComponentRef } from 'react';
import { StyleSheet, type Text } from 'react-native';

import { EMPTY_EXAM_DRAFT, flattenQuestions, type ExamDraft } from '../exam/exam-model';
import { ExamQuestionBody } from '../ui/exam-question';
import { examSections, group, question, section } from '../../test-support/exam-fixtures';

// exercise-bodies pulls in the lesson player; the exam body itself plays nothing.
jest.mock('expo-audio', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoAudio);
jest.mock('expo-speech', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoSpeech);

type Props = ComponentProps<typeof ExamQuestionBody>;
/** A clip nobody has pressed yet. */
const READY: NonNullable<Props['audio']> = { state: 'ready', loading: false, unavailable: false, failed: false, speed: '1', setSpeed: () => undefined, position: 0, duration: 0, play: () => undefined };

/** The default paper: q1 mcq, q2 true_false, q3 fill_blank, q4 arrange_sentence, q5 writing. */
const entry = (number: number) => flattenQuestions(examSections())[number - 1];

async function show(number: number, over: Partial<Props> = {}) {
  const onChange = jest.fn<void, [ExamDraft]>();
  const onImageRetry = jest.fn();
  await render(
    <ExamQuestionBody
      entry={entry(number)}
      draft={EMPTY_EXAM_DRAFT}
      locked={false}
      headingRef={createRef<ComponentRef<typeof Text>>()}
      onChange={onChange}
      onImageRetry={onImageRetry}
      {...over}
    />,
  );
  return { onChange, onImageRetry };
}

describe('ExamQuestionBody', () => {
  it('heads the question with its part, prompt and content', async () => {
    await show(1);
    expect(screen.getByRole('header', { name: 'Phần 1 · Nghe' })).toBeTruthy();
    expect(screen.getByText('Nghe và chọn đáp án đúng.')).toBeTruthy();
    expect(screen.getByText('Câu hỏi 1')).toBeTruthy();
  });

  it('mcq: a tap sends the option id', async () => {
    const { onChange } = await show(1);
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    await act(async () => void fireEvent.press(screen.getByRole('radio', { name: 'B. 香蕉' })));
    expect(onChange.mock.calls).toEqual([[{ choice: 'b', value: null, text: '', order: [] }]]);
  });

  it('mcq: the picked option is the checked one', async () => {
    await show(1, { draft: { ...EMPTY_EXAM_DRAFT, choice: 'c' } });
    expect(screen.getByRole('radio', { name: 'C. 西瓜' }).props.accessibilityState).toEqual({ checked: true, disabled: false });
    expect(screen.getByRole('radio', { name: 'A. 苹果' }).props.accessibilityState).toEqual({ checked: false, disabled: false });
  });

  it('true_false: Đúng and Sai send a boolean', async () => {
    const { onChange } = await show(2);
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    await act(async () => void fireEvent.press(screen.getByRole('radio', { name: 'B. Sai' })));
    await act(async () => void fireEvent.press(screen.getByRole('radio', { name: 'A. Đúng' })));
    expect(onChange.mock.calls).toEqual([[{ choice: null, value: false, text: '', order: [] }], [{ choice: null, value: true, text: '', order: [] }]]);
  });

  it('true_false: a saved false shows Sai checked', async () => {
    await show(2, { draft: { ...EMPTY_EXAM_DRAFT, value: false } });
    expect(screen.getByRole('radio', { name: 'B. Sai' }).props.accessibilityState).toEqual({ checked: true, disabled: false });
    expect(screen.getByRole('radio', { name: 'A. Đúng' }).props.accessibilityState).toEqual({ checked: false, disabled: false });
  });

  it('fill_blank: typing sends the raw text, capped at 200', async () => {
    const { onChange } = await show(3);
    const input = screen.getByLabelText('Câu trả lời của bạn');
    expect(input.props.maxLength).toBe(200);
    await act(async () => void fireEvent.changeText(input, ' 茶'));
    expect(onChange.mock.calls).toEqual([[{ choice: null, value: null, text: ' 茶', order: [] }]]);
  });

  it('fill_blank: Return hands over what the field holds', async () => {
    const onSubmit = jest.fn<void, [ExamDraft]>();
    await show(3, { onSubmit });
    await act(async () => void fireEvent(screen.getByLabelText('Câu trả lời của bạn'), 'submitEditing', { nativeEvent: { text: '茶' } }));
    expect(onSubmit.mock.calls).toEqual([[{ choice: null, value: null, text: '茶', order: [] }]]);
  });

  it('fill_blank: shows the error it is given as an alert', async () => {
    await show(3, { error: 'Câu trả lời tối đa 200 ký tự.' });
    expect(screen.getByRole('alert')).toHaveTextContent('Câu trả lời tối đa 200 ký tự.');
  });

  it('arrange_sentence: a word is added, then taken back', async () => {
    const { onChange } = await show(4, { draft: { ...EMPTY_EXAM_DRAFT, order: ['t1'] } });
    await act(async () => void fireEvent.press(screen.getByRole('button', { name: 'Thêm 我' })));
    await act(async () => void fireEvent.press(screen.getByRole('button', { name: 'Bỏ 喝 khỏi câu' })));
    expect(onChange.mock.calls).toEqual([[{ choice: null, value: null, text: '', order: ['t1', 't2'] }], [{ choice: null, value: null, text: '', order: [] }]]);
  });

  it('locked: nothing can be picked, typed or moved', async () => {
    const mcq = await show(1, { locked: true });
    for (const radio of screen.getAllByRole('radio')) {
      expect(radio.props.accessibilityState.disabled).toBe(true);
      await act(async () => void fireEvent.press(radio));
    }
    expect(mcq.onChange).not.toHaveBeenCalled();
    await screen.unmount();

    await show(3, { locked: true });
    expect(screen.getByLabelText('Câu trả lời của bạn').props.editable).toBe(false);
    await screen.unmount();

    const arrange = await show(4, { locked: true, draft: { ...EMPTY_EXAM_DRAFT, order: ['t1'] } });
    await act(async () => void fireEvent.press(screen.getByRole('button', { name: 'Thêm 我' })));
    await act(async () => void fireEvent.press(screen.getByRole('button', { name: 'Bỏ 喝 khỏi câu' })));
    expect(arrange.onChange).not.toHaveBeenCalled();
  });

  it('a type the exam cannot answer says so and offers no control', async () => {
    await show(5);
    expect(screen.getByText('Dạng câu này chưa hỗ trợ trong bài thi.')).toBeTruthy();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryByLabelText('Câu trả lời của bạn')).toBeNull();
  });

  it('never offers a play or replay control', async () => {
    await show(1);
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.queryByLabelText('Nghe câu hỏi')).toBeNull();
    expect(screen.queryByLabelText('Phát âm thanh')).toBeNull();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('a question that carries a clip shows its player between the content and the picture, and still takes an answer', async () => {
    const clip = { mediaId: 801, kind: 'audio' as const, mimeType: 'audio/mpeg', durationMs: 4_000 };
    const picture = { mediaId: 701, kind: 'image' as const, mimeType: 'image/png', durationMs: null, altText: 'Một tách trà' };
    const [withClip] = flattenQuestions([section(1, 'listening', [group('s1-g1', [question(1, 'mcq', { audio: clip, image: picture })])])]);
    const play = jest.fn();
    const audio = { ...READY, play };
    const { onChange } = await show(1, { entry: withClip, audio, imageUri: 'https://api.test/api/v1/media/701/content?expires=1&signature=ab' });
    expect(screen.getByLabelText('Tốc độ phát phần nghe')).toBeTruthy();
    expect(screen.getByText('00:00 / 00:00')).toBeTruthy();
    const order = JSON.stringify(screen.toJSON());
    const at = (text: string) => order.indexOf(text);
    expect(at('Câu hỏi 1')).toBeGreaterThan(-1);
    expect(at('Câu hỏi 1')).toBeLessThan(at('Tốc độ phát phần nghe'));
    expect(at('0,75×')).toBeLessThan(at('"accessibilityLabel":"Phát"'));
    expect(at('"accessibilityLabel":"Phát"')).toBeLessThan(at('Một tách trà'));

    await act(async () => void fireEvent.press(screen.getByRole('button', { name: 'Phát' })));
    expect(play).toHaveBeenCalledTimes(1);
    await act(async () => void fireEvent.press(screen.getByRole('radio', { name: 'B. 香蕉' })));
    expect(onChange).toHaveBeenCalledWith({ choice: 'b', value: null, text: '', order: [] });
  });

  it('the clip controls are at least 44 pt, and locked nothing of the clip can be pressed', async () => {
    const play = jest.fn();
    const setSpeed = jest.fn();
    await show(1, { audio: { ...READY, play, setSpeed }, locked: true });
    for (const name of ['0,75×', '1×', 'Phát']) {
      // The speeds are radios (they say their state on TalkBack), Phát a button.
      const control = screen.queryByRole('radio', { name }) ?? screen.getByRole('button', { name });
      expect(control.props.accessibilityState.disabled).toBe(true);
      const { minWidth, minHeight } = StyleSheet.flatten(control.props.style) as { minWidth: number; minHeight: number };
      expect(minWidth).toBeGreaterThanOrEqual(44);
      expect(minHeight).toBeGreaterThanOrEqual(44);
      await act(async () => void fireEvent.press(control));
    }
    expect(play).not.toHaveBeenCalled();
    expect(setSpeed).not.toHaveBeenCalled();
  });

  it('a clip that cannot be granted says so in place of the player, with the speed choice still there', async () => {
    await show(1, { audio: { ...READY, unavailable: true } });
    expect(screen.getByRole('alert')).toHaveTextContent('Không tải được âm thanh.');
    expect(screen.queryByRole('button', { name: 'Phát' })).toBeNull();
    expect(screen.queryByText('00:00 / 00:00')).toBeNull();
    expect(screen.getByLabelText('Tốc độ phát phần nghe')).toBeTruthy();
  });

  it('shows the picture from the uri it is given, named by its alt text', async () => {
    await show(3, { imageUri: 'https://api.test/api/v1/media/601/content?expires=1&signature=ab' });
    expect(screen.getByLabelText('Một tách trà').props.source).toEqual({ uri: 'https://api.test/api/v1/media/601/content?expires=1&signature=ab' });
  });

  it('names a picture without alt text by its question number', async () => {
    const plain = flattenQuestions([section(1, 'reading', [group('s1-g1', [question(1), question(2, 'mcq', { image: { mediaId: 701, kind: 'image', mimeType: 'image/png', durationMs: null } })])])]);
    await show(1, { entry: plain[1], imageUri: 'https://api.test/api/v1/media/701/content?expires=1&signature=ab' });
    expect(screen.getByLabelText('Hình minh hoạ câu 2')).toBeTruthy();
  });

  it('shows no picture until a uri is granted', async () => {
    await show(3);
    expect(screen.getByLabelText('Câu trả lời của bạn')).toBeTruthy();
    expect(screen.queryByLabelText('Một tách trà')).toBeNull();
  });

  it('a picture that fails says so and asks for a fresh grant', async () => {
    const { onImageRetry } = await show(3, { imageUri: 'https://api.test/api/v1/media/601/content?expires=1&signature=ab' });
    await act(async () => void fireEvent(screen.getByLabelText('Một tách trà'), 'error'));
    expect(screen.getByRole('alert')).toHaveTextContent('Không tải được hình của câu này.');
    expect(screen.queryByLabelText('Một tách trà')).toBeNull();
    await act(async () => void fireEvent.press(screen.getByRole('button', { name: 'Tải lại hình' })));
    expect(onImageRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Một tách trà')).toBeTruthy();
  });
});
