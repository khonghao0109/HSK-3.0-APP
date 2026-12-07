/** The body of one exam question (M7.7c Pha E; web exam-take answer block, spec-gaps C10 and C11). */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef, type ComponentProps, type ComponentRef } from 'react';
import type { Text } from 'react-native';

import { EMPTY_EXAM_DRAFT, flattenQuestions, type ExamDraft } from '../exam/exam-model';
import { ExamQuestionBody } from '../ui/exam-question';
import { examSections, group, question, section } from '../../test-support/exam-fixtures';

// exercise-bodies pulls in the lesson player; the exam body itself plays nothing.
jest.mock('expo-audio', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoAudio);
jest.mock('expo-speech', () => jest.requireActual<typeof import('../../test-support/fake-media')>('../../test-support/fake-media').expoSpeech);

type Props = ComponentProps<typeof ExamQuestionBody>;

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

  // Open product item: a clip of one question or group (Q123) is parsed but not played yet.
  it('a question or group that carries its own clip still shows and takes an answer, with no player', async () => {
    const clip = { mediaId: 801, kind: 'audio' as const, mimeType: 'audio/mpeg', durationMs: 4_000 };
    const clips = flattenQuestions([section(1, 'listening', [group('s1-g1', [question(1, 'mcq', { audio: clip }), question(2)], { audio: { ...clip, mediaId: 802 } })])]);
    for (const withClip of clips) {
      const { onChange } = await show(1, { entry: withClip });
      expect(screen.getByText('Nghe và chọn đáp án đúng.')).toBeTruthy();
      expect(screen.queryAllByRole('button')).toHaveLength(0);
      await act(async () => void fireEvent.press(screen.getByRole('radio', { name: 'B. 香蕉' })));
      expect(onChange).toHaveBeenCalledWith({ choice: 'b', value: null, text: '', order: [] });
      await screen.unmount();
    }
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
