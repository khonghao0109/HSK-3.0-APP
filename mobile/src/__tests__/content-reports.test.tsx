/** "Báo lỗi nội dung" and "Yêu cầu hỗ trợ của bạn" (Q519; mobile/support.html). */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { AccessibilityInfo, Keyboard, ScrollView, Text, TextInput } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { MyReport } from '../api/content-report-contract';
import { NetworkError } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { MY_REPORTS, REPORT, type ReportTarget } from '../reports/report-model';
import { MyReports } from '../ui/my-reports';
import { ReportButton } from '../ui/report-dialog';
import { fail, fakeSession, meta, ok } from '../../test-support/profile-fixtures';

jest.mock('expo-router', () => ({ useFocusEffect: () => undefined }));
/** As iOS: a closed modal stays until it says it has gone (the preset's drops it at once). */
jest.mock('react-native/Libraries/Modal/Modal', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  return {
    __esModule: true,
    default: ({
      testID,
      visible = true,
      animationType,
      onDismiss,
      children,
    }: {
      testID?: string;
      visible?: boolean;
      animationType?: string;
      onDismiss?: () => void;
      children?: string;
    }) => createElement('Modal', { testID, visible, animationType, onDismiss }, visible ? children : null),
  };
});

type Call = { path: string; method: string; body: unknown };
let calls: Call[];
let reply: (call: Call) => Response | Error | Promise<Response>;
const request = jest.fn(async (path: string, init?: RequestInit) => {
  const call = { path, method: init?.method ?? 'GET', body: init?.body ? (JSON.parse(String(init.body)) as unknown) : undefined };
  calls.push(call);
  const answer = reply(call);
  if (answer instanceof Error) throw answer;
  return answer;
});
beforeEach(() => {
  calls = [];
});

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };
const show = async (children: React.ReactNode) => {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={fakeSession(request)}>{children}</SessionProvider>
    </SafeAreaProvider>,
  );
  await act(async () => undefined);
};
const press = async (role: 'button' | 'radio', name: string) => {
  await act(async () => void fireEvent.press(screen.getByRole(role, { name })));
  await act(async () => undefined);
};
const type = (label: string, text: string) => act(async () => void fireEvent.changeText(screen.getByLabelText(label), text));

describe('Báo lỗi nội dung', () => {
  const done = jest.fn();
  beforeEach(() => done.mockClear());
  const open = async (target: ReportTarget = { targetType: 'lesson', targetId: 3 }) => {
    await show(<ReportButton target={target} label="Bài 1: Xin chào" onDone={done} />);
    await press('button', REPORT.button);
  };

  it('says what is reported and offers the categories of that content', async () => {
    await open({ targetType: 'video', targetId: 7 });
    expect(screen.getByText('Bài 1: Xin chào')).toBeTruthy();
    expect(screen.getAllByRole('radio').map((radio) => radio.props.accessibilityLabel as string)).toEqual([
      'Âm thanh lỗi',
      'Nội dung không phù hợp',
      'Vi phạm bản quyền',
      'Lỗi khác',
    ]);
  });

  it('sends the choice and the trimmed text, closes and says so', async () => {
    reply = () => ok({ alreadyReported: true }, 201);
    await open();
    await press('radio', 'Đáp án sai');
    await type(REPORT.description, '  câu 2  ');
    await press('button', REPORT.submit);
    expect(calls).toEqual([{ path: '/content-reports', method: 'POST', body: { targetType: 'lesson', targetId: 3, category: 'wrong_answer', description: 'câu 2' } }]);
    expect(done).toHaveBeenCalledWith(REPORT.already);
    expect(screen.queryByTestId('report-dialog')).toBeNull();
  });

  it('keeps the description and the buttons in view once the keyboard is up, and as the text grows', async () => {
    const toEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockImplementation(() => undefined);
    const focused = jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(undefined);
    const listen = jest.spyOn(Keyboard, 'addListener');
    try {
      await open();
      const grow = () => act(async () => void fireEvent(screen.getByTestId('report-dialog-scroll'), 'contentSizeChange', 358, 900));
      await grow();
      expect(toEnd).not.toHaveBeenCalled();
      focused.mockReturnValue(screen.getByLabelText(REPORT.description) as never);
      const shown = listen.mock.calls.filter(([event]) => event === 'keyboardDidShow');
      expect(shown).toHaveLength(1);
      await act(async () => shown[0]?.[1]({} as never));
      expect(toEnd).toHaveBeenCalledTimes(1);
      await grow();
      expect(toEnd).toHaveBeenCalledTimes(2);
    } finally {
      toEnd.mockRestore();
      focused.mockRestore();
      listen.mockRestore();
    }
  });

  it('"Lỗi khác" needs a description', async () => {
    await open();
    await press('radio', 'Lỗi khác');
    await press('button', REPORT.submit);
    expect(screen.getByText(REPORT.descriptionMissing)).toBeTruthy();
    expect(calls).toEqual([]);
  });

  it('offline keeps the dialog, the choice and the text, then sends them', async () => {
    reply = () => new NetworkError();
    await open();
    await press('radio', 'Âm thanh lỗi');
    await type(REPORT.description, 'mất tiếng');
    await press('button', REPORT.submit);
    expect(screen.getByText(REPORT.failed)).toBeTruthy();
    expect(screen.getByLabelText(REPORT.description).props.value).toBe('mất tiếng');
    expect(screen.getByRole('radio', { name: 'Âm thanh lỗi' }).props.accessibilityState).toEqual({ checked: true });
    reply = () => ok({ alreadyReported: false }, 201);
    await press('button', REPORT.submit);
    expect(calls[1]).toEqual(calls[0]);
    expect(done).toHaveBeenCalledWith(REPORT.sent);
  });

  it('says when the daily limit is reached', async () => {
    reply = () => fail(429, 'CONTENT_REPORT_DAILY_LIMIT');
    await open();
    await press('button', REPORT.submit);
    expect(screen.getByText(REPORT.limit)).toBeTruthy();
    expect(done).not.toHaveBeenCalled();
  });

  it('a send cancelled on the way does not close the dialog opened after it', async () => {
    let finish: (response: Response) => void = () => undefined;
    reply = () => new Promise((resolve) => (finish = resolve));
    await open();
    await press('button', REPORT.submit);
    await press('button', REPORT.cancel);
    await press('button', REPORT.button);
    await type(REPORT.description, 'báo lỗi thứ hai');
    await act(async () => finish(ok({ alreadyReported: false }, 201)));
    expect(done).toHaveBeenCalledWith(REPORT.sent);
    expect(screen.getByLabelText(REPORT.description).props.value).toBe('báo lỗi thứ hai');
  });

  it('Huỷ forgets the text', async () => {
    await open();
    await type(REPORT.description, 'nháp');
    await press('button', REPORT.cancel);
    await press('button', REPORT.button);
    expect(screen.getByLabelText(REPORT.description).props.value).toBe('');
  });
});

describe('Yêu cầu hỗ trợ của bạn', () => {
  const report = (id: number, data: Partial<MyReport> = {}): MyReport => ({
    id,
    targetLabel: `Nội dung ${id}`,
    category: 'wrong_meaning',
    description: null,
    status: 'new',
    reply: null,
    createdAt: '2026-12-01T03:30:00.000Z',
    closedAt: null,
    updatedAt: '2026-12-02T03:30:00.000Z',
    canAppeal: false,
    appeal: null,
    ...data,
  });
  const closed = report(5, { status: 'rejected', reply: 'Nghĩa này đúng.', closedAt: '2026-12-02T03:30:00.000Z', canAppeal: true });
  const appealed: MyReport = {
    ...closed,
    canAppeal: false,
    appeal: { reason: 'Từ điển khác ghi khác', status: 'new', reply: null, createdAt: '2026-12-03T03:30:00.000Z', closedAt: null },
  };
  const page = (data: MyReport[], total = data.length) =>
    new Response(JSON.stringify({ success: true, data, meta: { ...meta, pagination: { page: 1, limit: 10, total, totalPages: 1 } } }));
  const open = async (items: MyReport[], total?: number) => {
    reply = () => page(items, total);
    await show(
      <>
        <Text>Hồ sơ</Text>
        <MyReports />
      </>,
    );
  };

  it('says when nothing was sent', async () => {
    await open([]);
    expect(screen.getByText(MY_REPORTS.empty)).toBeTruthy();
  });

  it('shows the status, the update time and the answer; only a closed report can be appealed', async () => {
    await open([closed, report(4, { status: 'in_progress' })]);
    const first = within(screen.getByTestId('report-5'));
    expect(first.getByText('Báo lỗi nội dung - Nội dung 5')).toBeTruthy();
    expect(first.getByText('Không phải lỗi')).toBeTruthy();
    expect(first.getByText('Cập nhật: 02/12/2026 10:30')).toBeTruthy();
    expect(first.getByText(/Nghĩa này đúng\./)).toBeTruthy();
    expect(first.getByRole('button', { name: 'Gửi khiếu nại #5' })).toBeTruthy();
    const second = within(screen.getByTestId('report-4'));
    expect(second.getByText('Đang xử lý')).toBeTruthy();
    expect(second.queryByRole('button')).toBeNull();
  });

  it('past 30 days says so', async () => {
    await open([{ ...closed, canAppeal: false }]);
    expect(screen.getByText(MY_REPORTS.expired)).toBeTruthy();
  });

  it('sends an appeal with its reason, and shows it', async () => {
    await open([closed]);
    await press('button', 'Gửi khiếu nại #5');
    await press('button', MY_REPORTS.appeal);
    expect(screen.getByText(MY_REPORTS.reasonMissing)).toBeTruthy();
    expect(calls).toHaveLength(1);
    await type(MY_REPORTS.reason, ' Từ điển khác ghi khác ');
    reply = () => ok(appealed, 201);
    await press('button', MY_REPORTS.appeal);
    expect(calls[1]).toEqual({ path: '/content-reports/5/appeal', method: 'POST', body: { reason: 'Từ điển khác ghi khác' } });
    expect(screen.queryByTestId('appeal-dialog')).toBeNull();
    expect(screen.getByText(MY_REPORTS.appealSent)).toBeTruthy();
    expect(screen.getByText('Đã nhận')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Gửi khiếu nại #5' })).toBeNull();
  });

  it('a refused appeal keeps the reason', async () => {
    await open([closed]);
    await press('button', 'Gửi khiếu nại #5');
    await type(MY_REPORTS.reason, 'lý do');
    reply = () => fail(409, 'CONTENT_REPORT_APPEAL_EXPIRED');
    await press('button', MY_REPORTS.appeal);
    expect(screen.getByText(MY_REPORTS.expired)).toBeTruthy();
    expect(screen.getByLabelText(MY_REPORTS.reason).props.value).toBe('lý do');
  });

  it('an appeal cancelled on the way keeps the one opened after it', async () => {
    await open([closed, { ...closed, id: 4 }]);
    let finish: (response: Response) => void = () => undefined;
    reply = () => new Promise((resolve) => (finish = resolve));
    await press('button', 'Gửi khiếu nại #5');
    await type(MY_REPORTS.reason, 'lý do 5');
    await press('button', MY_REPORTS.appeal);
    await press('button', REPORT.cancel);
    await press('button', 'Gửi khiếu nại #4');
    await type(MY_REPORTS.reason, 'lý do 4');
    await act(async () => finish(ok(appealed, 201)));
    expect(screen.getByText(MY_REPORTS.appealSent)).toBeTruthy();
    expect(screen.getByLabelText(MY_REPORTS.reason).props.value).toBe('lý do 4');
  });

  it('reaches the last page when a new report moved the pages', async () => {
    const ids = (...list: number[]) => list.map((id) => report(id));
    await open(ids(20, 19, 18, 17, 16, 15, 14, 13, 12, 11), 20);
    reply = () => page(ids(11, 10, 9, 8, 7, 6, 5, 4, 3, 2), 21);
    await press('button', MY_REPORTS.more);
    reply = () => page(ids(1), 21);
    await press('button', MY_REPORTS.more);
    expect(calls.at(-1)?.path).toBe('/content-reports?page=3&limit=10');
    expect(screen.getAllByTestId(/^report-/)).toHaveLength(20);
    expect(screen.queryByRole('button', { name: MY_REPORTS.more })).toBeNull();
  });

  it('an appeal and a page on their way at once keep each other, whichever ends first', async () => {
    const rows = [...Array.from({ length: 9 }, (_, index) => report(20 - index)), closed];
    for (const appealFirst of [true, false]) {
      await open(rows, 12);
      let finishPage: (response: Response) => void = () => undefined;
      let finishAppeal: (response: Response) => void = () => undefined;
      reply = (call) => new Promise((resolve) => (call.method === 'POST' ? (finishAppeal = resolve) : (finishPage = resolve)));
      await press('button', MY_REPORTS.more);
      await press('button', 'Gửi khiếu nại #5');
      await type(MY_REPORTS.reason, 'lý do');
      await press('button', MY_REPORTS.appeal);
      const ends = [() => finishAppeal(ok(appealed, 201)), () => finishPage(page([report(4), report(3)], 12))];
      for (const end of appealFirst ? ends : ends.reverse()) await act(async () => end());
      expect(screen.getAllByTestId(/^report-/)).toHaveLength(12);
      expect(screen.queryByRole('button', { name: 'Gửi khiếu nại #5' })).toBeNull();
      await screen.unmount();
    }
  });

  it('reads the list again when the report was already appealed', async () => {
    await open([closed]);
    await press('button', 'Gửi khiếu nại #5');
    await type(MY_REPORTS.reason, 'lý do');
    reply = (call) => (call.method === 'POST' ? fail(409, 'CONTENT_REPORT_ALREADY_APPEALED') : page([appealed]));
    await press('button', MY_REPORTS.appeal);
    expect(screen.getByText(MY_REPORTS.alreadyAppealed)).toBeTruthy();
    await press('button', REPORT.cancel);
    expect(screen.queryByRole('button', { name: 'Gửi khiếu nại #5' })).toBeNull();
  });

  it('VoiceOver hears every refusal and every appeal sent, then lands on the report', async () => {
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);
    try {
      await open([closed, { ...closed, id: 4 }]);
      // Both are the preset's shared mocks: earlier tests called them.
      say.mockClear();
      focus.mockClear();
      for (const id of [5, 4]) {
        await press('button', `Gửi khiếu nại #${id}`);
        await press('button', MY_REPORTS.appeal);
        expect(say).toHaveBeenLastCalledWith(MY_REPORTS.reasonMissing);
        await type(MY_REPORTS.reason, 'lý do');
        reply = () => ok({ ...appealed, id }, 201);
        await press('button', MY_REPORTS.appeal);
        expect(say).toHaveBeenLastCalledWith(MY_REPORTS.appealSent);
      }
      expect(say).toHaveBeenCalledTimes(4);
      await act(async () => void fireEvent(screen.getByTestId('appeal-dialog-modal'), 'dismiss'));
      expect(focus).toHaveBeenCalledTimes(1);
    } finally {
      say.mockRestore();
      focus.mockRestore();
    }
  });

  it('loads more, keeps the rows when it fails and drops repeats', async () => {
    await open(
      Array.from({ length: 10 }, (_, index) => report(20 - index)),
      12,
    );
    reply = () => new NetworkError();
    await press('button', MY_REPORTS.more);
    expect(screen.getByText(MY_REPORTS.moreFailed)).toBeTruthy();
    reply = () => page([report(11), report(10), report(9)], 12);
    await press('button', MY_REPORTS.more);
    expect(calls.at(-1)?.path).toBe('/content-reports?page=2&limit=10');
    expect(screen.getAllByTestId(/^report-/)).toHaveLength(12);
    expect(screen.queryByRole('button', { name: MY_REPORTS.more })).toBeNull();
  });
});
