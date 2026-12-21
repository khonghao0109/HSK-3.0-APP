import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LearnerToastProvider } from '@/features/learner-shell/learner-toast';

import { ReportContentButton } from './report-dialog';
import { REPORT_COPY, type ReportTarget } from './report-values';

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
}));

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  // jsdom has no modal dialog.
  for (const name of ['showModal', 'close'] as const) {
    Object.defineProperty(HTMLDialogElement.prototype, name, {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = name === 'showModal';
      },
    });
  }
});

const answer = (status: number, body: unknown) =>
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify(body), { status }),
  );
const WORD: ReportTarget = { targetType: 'word', targetId: 7 };

function open(target: ReportTarget = WORD) {
  render(
    <LearnerToastProvider>
      <ReportContentButton target={target} label="借 (jiè)" />
    </LearnerToastProvider>,
  );
  const button = screen.getByRole('button', { name: REPORT_COPY.button });
  fireEvent.click(button);
  return button;
}
const type = (text: string) =>
  fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
const choose = (value: string) =>
  fireEvent.change(screen.getByLabelText('Loại lỗi'), { target: { value } });
const submit = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Gửi báo lỗi' }));

describe('ReportContentButton (Q519)', () => {
  it('opens a named dialog that shows what is reported', () => {
    open();
    const dialog = screen.getByRole('dialog', { name: 'Báo lỗi nội dung' });
    expect(dialog).toHaveAccessibleDescription('Nội dung bị lỗi 借 (jiè)');
    expect(screen.getByLabelText('Mô tả (không bắt buộc)')).toHaveAttribute(
      'maxlength',
      '1000',
    );
  });

  it.each([
    [WORD, 6, 'Đáp án sai'],
    [
      { targetType: 'question', attemptId: 1, questionKey: 'q1' },
      6,
      'Sai pinyin / thanh điệu',
    ],
    [{ targetType: 'video', targetId: 1 }, 4, 'Sai nghĩa / dịch sai'],
  ] as const)('%j offers %i categories, not "%s"', (target, count, absent) => {
    open(target);
    expect(screen.getAllByRole('option')).toHaveLength(count);
    expect(screen.queryByRole('option', { name: absent })).toBeNull();
  });

  it('sends, closes, says so and gives the focus back', async () => {
    answer(201, { success: true, data: { alreadyReported: false } });
    const button = open();
    choose('wrong_pinyin');
    type('  thanh 4  ');
    submit();
    await screen.findByText(REPORT_COPY.sent);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/learner/content-reports',
      expect.objectContaining({
        body: JSON.stringify({
          ...WORD,
          category: 'wrong_pinyin',
          description: 'thanh 4',
        }),
      }),
    );
    // The dialog closes in an effect after the toast shows; on a busy
    // machine that effect may not have run yet, so wait for it.
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(button).toHaveFocus();
  });

  it('opened again while it fades out, the form is a new one (L-F2b1)', () => {
    const button = open();
    type('thanh 4');
    const dialog = screen.getByRole<HTMLDialogElement>('dialog');
    dialog.getAnimations = () => [{ finished: new Promise(() => {}) }] as never;
    fireEvent.click(screen.getByRole('button', { name: REPORT_COPY.cancel }));
    expect(dialog.open).toBe(false);
    expect(dialog.querySelector('textarea')).toHaveValue('thanh 4');
    fireEvent.click(button);
    expect(screen.getByRole('textbox')).toHaveValue('');
  });

  it('says when the learner already reported it', async () => {
    answer(201, { success: true, data: { alreadyReported: true } });
    open();
    submit();
    expect(await screen.findByText(REPORT_COPY.already)).toBeInTheDocument();
  });

  it('"Lỗi khác" needs a description', () => {
    open();
    choose('other');
    submit();
    const text = screen.getByLabelText('Mô tả');
    expect(text).toHaveFocus();
    expect(text).toBeInvalid();
    expect(text).toHaveAccessibleDescription(REPORT_COPY.descriptionMissing);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a network failure keeps the dialog and what was written', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    open();
    choose('audio_problem');
    type('mất tiếng');
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      REPORT_COPY.failed,
    );
    expect(screen.getByRole('textbox')).toHaveValue('mất tiếng');
    expect(screen.getByLabelText('Loại lỗi')).toHaveValue('audio_problem');

    answer(201, { success: true, data: { alreadyReported: false } });
    submit();
    expect(await screen.findByText(REPORT_COPY.sent)).toBeInTheDocument();
  });

  it.each([
    [429, 'CONTENT_REPORT_DAILY_LIMIT', REPORT_COPY.limit],
    [429, undefined, REPORT_COPY.failed],
    [404, undefined, REPORT_COPY.gone],
  ])('%i %s is explained', async (status, code, text) => {
    answer(status, { success: false, error: { code } });
    open();
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  it('a lost session goes to sign-in', async () => {
    answer(401, {});
    open();
    submit();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/sign-in'));
  });

  it('a send cancelled on the way does not close the dialog opened after it', async () => {
    let finish: (response: Response) => void = () => {};
    fetchMock.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const button = open();
    submit();
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }));
    fireEvent.click(button);
    type('báo lỗi thứ hai');
    finish(Response.json({ data: { alreadyReported: false } }));
    // It was sent, so the learner is told.
    expect(await screen.findByText(REPORT_COPY.sent)).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('báo lỗi thứ hai');
  });

  it('cancel forgets the text', () => {
    const button = open();
    type('nháp');
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }));
    expect(button).toHaveFocus();
    fireEvent.click(button);
    expect(screen.getByRole('textbox')).toHaveValue('');
  });
});
