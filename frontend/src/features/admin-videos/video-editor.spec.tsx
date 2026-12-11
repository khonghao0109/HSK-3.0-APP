import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { push, refresh, replace } = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh, replace }),
}));

import { VideoEditor, type VideoEditorInitial } from './video-editor';

const levels = [{ id: 3, code: 'HSK3' }];
const word = {
  hanzi: '退房',
  wordId: 8,
  levelId: null,
  levelCode: null,
  pinyin: null,
  meaningVi: null,
  occurrences: 1,
  status: 'pending' as const,
};
const initial: VideoEditorInitial = {
  metadata: {
    youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ',
    title: 'Đặt phòng',
    channel: '',
    description: '',
    levelId: '3',
    orderIndex: '1',
  },
  lines: [
    {
      start: '00:00:01',
      end: '00:00:03',
      hanzi: '退房',
      pinyin: '',
      meaningVi: '',
    },
  ],
  tags: { 退房: { levelId: 3, levelCode: 'HSK3' }, 不见: { levelId: 3 } },
};

function json(data: unknown, status = 200) {
  return new Response(
    JSON.stringify(
      status < 400 ? { success: true, data } : { success: false, error: data },
    ),
    { status },
  );
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const body = (call: number) =>
  JSON.parse(String((fetchMock.mock.calls[call]?.[1] as RequestInit).body));

const segmented = () => json({ lines: [], words: [word] });
const withMeaning = {
  ...initial,
  lines: [{ ...initial.lines[0]!, meaningVi: 'Trả phòng' }],
};

describe('VideoEditor', () => {
  it('segments the loaded lines, shows tags on top, and a removed tag goes back to "Chờ gắn"', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(segmented());
    render(
      <VideoEditor
        videoId={41}
        levels={levels}
        initial={initial}
        archived={false}
      />,
    );
    expect(
      await screen.findByText('1 từ · 1 từ đã gắn nghĩa, 0 từ chờ gắn.'),
    ).toBeVisible();
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      '/api/admin/videos/subtitles/preview',
    );
    await user.click(screen.getByRole('button', { name: 'Bỏ gắn từ 退房' }));
    expect(
      screen.getByText('1 từ · 0 từ đã gắn nghĩa, 1 từ chờ gắn.'),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Gắn từ 退房' })).toHaveFocus();
  });

  it('segments edited lines again, then sends the revision with the tags still segmented', async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(segmented())
      .mockResolvedValueOnce(segmented())
      .mockResolvedValueOnce(
        json({ videoId: 41, revisionId: 7, idempotent: false }),
      );
    render(
      <VideoEditor
        videoId={41}
        levels={levels}
        initial={initial}
        archived={false}
      />,
    );
    await screen.findByText(/^1 từ ·/u);
    await user.type(
      screen.getByLabelText('Nghĩa tiếng Việt dòng 1'),
      'Trả phòng',
    );
    await user.click(screen.getByRole('button', { name: 'Gửi duyệt' }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      '/api/admin/videos/subtitles/preview',
      '/api/admin/videos/subtitles/preview',
      '/api/admin/videos/41/revisions',
    ]);
    expect(body(2)).toEqual({
      youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ',
      title: 'Đặt phòng',
      channel: null,
      description: null,
      levelId: 3,
      orderIndex: 1,
      lines: [
        {
          startMs: 1000,
          endMs: 3000,
          hanzi: '退房',
          pinyin: null,
          meaningVi: 'Trả phòng',
        },
      ],
      wordTags: [{ hanzi: '退房', levelId: 3 }],
    });
    expect(screen.getByText('Đã gửi duyệt bản sửa mới.')).toBeVisible();
  });

  it('does not send a revision on Enter in a field', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(segmented());
    render(
      <VideoEditor
        videoId={41}
        levels={levels}
        initial={withMeaning}
        archived={false}
      />,
    );
    await screen.findByText(/^1 từ ·/u);
    await user.type(screen.getByLabelText(/Tiêu đề/u), '{Enter}');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('lists line problems and sends nothing', async () => {
    const user = userEvent.setup();
    render(
      <VideoEditor
        videoId={41}
        levels={levels}
        archived={false}
        initial={{
          ...initial,
          lines: [
            withMeaning.lines[0]!,
            {
              start: '00:00:02',
              end: '00:00:04',
              hanzi: '',
              pinyin: '',
              meaningVi: '',
            },
          ],
        }}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Gửi duyệt' }));
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(
      'Dòng 2: bắt đầu trước khi dòng trước kết thúc.',
    );
    expect(alert).toHaveTextContent('Dòng 2: cần chữ Hán.');
    expect(alert).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('parses pasted SRT into the line table', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(segmented()).mockResolvedValueOnce(
      json({
        lines: [
          {
            lineIndex: 1,
            startMs: 4000,
            endMs: 8500,
            hanzi: '您好',
            pinyin: null,
            meaningVi: null,
          },
        ],
        words: [{ ...word, hanzi: '您好', wordId: null }],
      }),
    );
    render(
      <VideoEditor
        videoId={41}
        levels={levels}
        initial={initial}
        archived={false}
      />,
    );
    await screen.findByText(/^1 từ ·/u);
    await user.click(screen.getByRole('tab', { name: 'Dán SRT' }));
    fireEvent.change(screen.getByLabelText('Nội dung SRT'), {
      target: { value: '1\n00:00:04,000 --> 00:00:08,500\n您好' },
    });
    await user.click(screen.getByRole('button', { name: 'Tách phụ đề' }));
    expect(
      await screen.findByText('Đã tách 1 dòng phụ đề từ SRT.'),
    ).toBeVisible();
    const tableTab = screen.getByRole('tab', { name: 'Bảng dòng thời gian' });
    expect(tableTab).toHaveAttribute('aria-selected', 'true');
    expect(tableTab).toHaveFocus();
    expect(screen.getByLabelText('Bắt đầu dòng 1')).toHaveValue('00:00:04');
    expect(screen.getByLabelText('Kết thúc dòng 1')).toHaveValue(
      '00:00:08,500',
    );
    expect(body(1)).toEqual({ srt: '1\n00:00:04,000 --> 00:00:08,500\n您好' });
    expect(
      within(
        screen.getByRole('table', { name: 'Từ đã tách từ phụ đề video' }),
      ).getByText('Chờ gắn'),
    ).toBeVisible();
  });

  it('shows the message of a backend error code', async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(segmented())
      .mockResolvedValueOnce(json({ code: 'VIDEO_WORD_TAGS_INVALID' }, 400));
    render(
      <VideoEditor
        videoId={41}
        levels={levels}
        archived={false}
        initial={withMeaning}
      />,
    );
    await screen.findByText(/^1 từ ·/u);
    await user.click(screen.getByRole('button', { name: 'Gửi duyệt' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Có từ gắn tay không hợp lệ',
    );
  });

  it('locks every control of an archived video', () => {
    fetchMock.mockResolvedValueOnce(segmented());
    render(
      <VideoEditor videoId={41} levels={levels} initial={initial} archived />,
    );
    expect(screen.getByLabelText(/Tiêu đề/u)).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Gửi duyệt' })).toBeDisabled();
    expect(
      screen.getByText('Video đã lưu trữ — không thể thay đổi.'),
    ).toBeVisible();
  });
});
