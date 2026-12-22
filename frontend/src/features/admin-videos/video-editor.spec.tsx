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
// jsdom has no modal dialogs.
for (const name of ['showModal', 'close'] as const)
  Object.defineProperty(HTMLDialogElement.prototype, name, {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = name === 'showModal';
    },
  });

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
  it('keeps the words and the lock of a running submit when a refresh brings a new revision (V2)', async () => {
    const user = userEvent.setup();
    let releasePreview: (response: Response) => void = () => {};
    fetchMock
      .mockResolvedValueOnce(segmented())
      .mockReturnValueOnce(
        new Promise<Response>((resolve) => {
          releasePreview = resolve;
        }),
      )
      .mockResolvedValueOnce(
        json({ videoId: 41, revisionId: 8, idempotent: false }),
      );
    const { rerender } = render(
      <VideoEditor
        latestRevisionId={1}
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
    // Another block refreshes the page: new props, a newer revision.
    rerender(
      <VideoEditor
        latestRevisionId={2}
        videoId={41}
        levels={levels}
        initial={{
          ...initial,
          lines: initial.lines.map((line) => ({ ...line })),
        }}
        archived={false}
      />,
    );
    expect(screen.getByLabelText(/Tiêu đề/u)).toBeDisabled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    releasePreview(segmented());
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('drops a load segmentation that comes back after a newer one (V2)', async () => {
    const user = userEvent.setup();
    let releaseLoad: (response: Response) => void = () => {};
    fetchMock
      .mockReturnValueOnce(
        new Promise<Response>((resolve) => {
          releaseLoad = resolve;
        }),
      )
      .mockResolvedValueOnce(
        json({ lines: [], words: [{ ...word, hanzi: '房间' }] }),
      );
    render(
      <VideoEditor
        latestRevisionId={1}
        videoId={41}
        levels={levels}
        initial={initial}
        archived={false}
      />,
    );
    await user.clear(screen.getByLabelText('Chữ Hán dòng 1'));
    await user.type(screen.getByLabelText('Chữ Hán dòng 1'), '房间');
    await user.click(screen.getByRole('button', { name: 'Tự tách từ' }));
    expect(await screen.findByRole('cell', { name: '房间' })).toBeVisible();
    releaseLoad(segmented());
    await new Promise((resolve) => setTimeout(resolve, 0));
    const table = screen.getByRole('table', {
      name: 'Từ đã tách từ phụ đề video',
    });
    expect(within(table).queryByText('退房')).toBeNull();
  });

  it('shows reloaded tags with their level, pinyin and meaning (V3)', async () => {
    fetchMock.mockResolvedValueOnce(
      json({ lines: [], words: [{ ...word, hanzi: '甪', wordId: null }] }),
    );
    render(
      <VideoEditor
        latestRevisionId={1}
        videoId={41}
        levels={levels}
        archived={false}
        initial={{
          ...initial,
          lines: [{ ...initial.lines[0]!, hanzi: '甪' }],
          tags: {
            甪: {
              wordId: 12,
              levelId: 6,
              levelCode: 'HSK6',
              pinyin: 'qiúyú',
              meaningVi: 'con tatu',
            },
          },
        }}
      />,
    );
    const row = (await screen.findByText('qiúyú')).closest('tr');
    expect(row).toHaveTextContent('甪qiúyúcon tatuHSK 6Đã gắn');
  });

  it('moves focus after removing the last line or the only one (V4)', async () => {
    const user = userEvent.setup();
    render(
      <VideoEditor
        latestRevisionId={1}
        videoId={41}
        levels={levels}
        archived={false}
        initial={{
          ...initial,
          lines: [
            initial.lines[0]!,
            { ...initial.lines[0]!, start: '00:00:04', end: '00:00:05' },
          ],
        }}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Xoá dòng phụ đề 2' }));
    expect(
      screen.getByRole('button', { name: 'Xoá dòng phụ đề 1' }),
    ).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Xoá dòng phụ đề 1' }));
    expect(screen.getByRole('button', { name: 'Thêm dòng' })).toHaveFocus();
  });

  it('segments the loaded lines, shows tags on top, and a removed tag goes back to "Chờ gắn"', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(segmented());
    render(
      <VideoEditor
        latestRevisionId={1}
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
        latestRevisionId={1}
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
        latestRevisionId={1}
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
        latestRevisionId={1}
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
        latestRevisionId={1}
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

  it('stops an SRT over 90 KB before calling the API (Q425)', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(segmented());
    render(
      <VideoEditor
        latestRevisionId={1}
        videoId={41}
        levels={levels}
        initial={initial}
        archived={false}
      />,
    );
    await screen.findByText(/^1 từ ·/u);
    await user.click(screen.getByRole('tab', { name: 'Dán SRT' }));
    // 30 001 hanzi are 90 003 UTF-8 bytes, though only 30 001 characters.
    fireEvent.change(screen.getByLabelText('Nội dung SRT'), {
      target: { value: '字'.repeat(30_001) },
    });
    await user.click(screen.getByRole('button', { name: 'Tách phụ đề' }));
    expect(
      await screen.findByText(
        'Nội dung SRT vượt 90 KB. Hãy chia video thành nhiều phần.',
      ),
    ).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  describe('"Tạo phụ đề tự động" (M3.8d)', () => {
    const NOTE =
      'Phụ đề do AI soạn, cần kiểm tra mốc thời gian và nghĩa trước khi gửi duyệt.';
    const draftLine = (startMs: number, endMs: number, hanzi: string) => ({
      lineIndex: 1,
      startMs,
      endMs,
      hanzi,
      pinyin: 'nín hǎo',
      meaningVi: 'Xin chào',
    });
    const button = () =>
      screen.getByRole('button', { name: 'Tạo phụ đề tự động' });
    const show = (lines = initial.lines) =>
      render(
        <VideoEditor
          latestRevisionId={1}
          videoId={41}
          levels={levels}
          initial={{ ...initial, lines }}
          archived={false}
        />,
      );

    it('locks the form, then fills an empty table from the saved link without asking', async () => {
      const user = userEvent.setup();
      let release: (response: Response) => void = () => {};
      fetchMock.mockReturnValueOnce(
        new Promise<Response>((resolve) => {
          release = resolve;
        }),
      );
      show([]);
      expect(screen.getByText(new RegExp(NOTE, 'u'))).toBeVisible();
      // An unsaved link is not the one that gets drafted.
      await user.type(screen.getByLabelText(/URL YouTube/u), 'x');
      await user.click(button());
      expect(
        screen.getByText('Đang tạo phụ đề… (có thể mất 1–2 phút)'),
      ).toBeVisible();
      expect(button()).toBeDisabled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls[0]?.[0]).toBe(
        '/api/admin/videos/subtitles/draft-from-youtube',
      );
      expect(body(0)).toEqual({ youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ' });
      release(
        json({
          lines: [draftLine(4000, 8500, '您好')],
          words: [{ ...word, hanzi: '您好' }],
          issues: [],
        }),
      );
      expect(
        await screen.findByText('Đã tạo 1 dòng phụ đề nháp.'),
      ).toBeVisible();
      expect(screen.getByLabelText('Kết thúc dòng 1')).toHaveValue(
        '00:00:08,500',
      );
      expect(screen.getByLabelText('Pinyin dòng 1')).toHaveValue('nín hǎo');
      expect(screen.getByLabelText('Nghĩa tiếng Việt dòng 1')).toHaveValue(
        'Xin chào',
      );
      expect(screen.getByRole('cell', { name: '您好' })).toBeVisible();
      expect(
        screen.getByRole('tab', { name: 'Bảng dòng thời gian' }),
      ).toHaveFocus();
      expect(button()).toBeEnabled();
      // Nothing is saved: only the draft call was made.
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('asks before it replaces lines; "Huỷ" keeps them', async () => {
      const user = userEvent.setup();
      fetchMock.mockResolvedValueOnce(segmented()).mockResolvedValueOnce(
        json({
          lines: [draftLine(0, 1000, '您好')],
          words: [],
          issues: [],
        }),
      );
      show();
      await screen.findByText(/^1 từ ·/u);
      await user.click(button());
      const dialog = screen.getByRole('dialog', {
        name: 'Thay phụ đề đang có?',
      });
      await user.click(within(dialog).getByRole('button', { name: 'Huỷ' }));
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(screen.getByLabelText('Chữ Hán dòng 1')).toHaveValue('退房');

      await user.click(button());
      await user.click(
        within(dialog).getByRole('button', { name: 'Thay phụ đề' }),
      );
      await screen.findByText('Đã tạo 1 dòng phụ đề nháp.');
      expect(screen.getByLabelText('Chữ Hán dòng 1')).toHaveValue('您好');
    });

    it('fills in rule-breaking lines too and lists their problems', async () => {
      const user = userEvent.setup();
      fetchMock.mockResolvedValueOnce(
        json({
          lines: [draftLine(0, 5000, '您好'), draftLine(4000, 6000, '谢谢')],
          words: [],
          issues: [{ line: 2, code: 'LINE_OVERLAP' }],
        }),
      );
      show([]);
      await user.click(button());
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(
        'Dòng 2: bắt đầu trước khi dòng trước kết thúc.',
      );
      expect(alert).toHaveFocus();
      expect(screen.getByLabelText('Chữ Hán dòng 2')).toHaveValue('谢谢');
    });

    it.each([
      ['words', () => segmented()],
      ['error', () => json({}, 503)],
    ])(
      'ignores the %s of a page-load segmentation that comes back late',
      async (_name, late) => {
        const user = userEvent.setup();
        let releaseLoad: (response: Response) => void = () => {};
        fetchMock
          .mockReturnValueOnce(
            new Promise<Response>((resolve) => {
              releaseLoad = resolve;
            }),
          )
          .mockResolvedValueOnce(
            json({
              lines: [draftLine(0, 1000, '您好')],
              words: [{ ...word, hanzi: '您好' }],
              issues: [],
            }),
          );
        show();
        await user.click(button());
        await user.click(screen.getByRole('button', { name: 'Thay phụ đề' }));
        await screen.findByText('Đã tạo 1 dòng phụ đề nháp.');
        releaseLoad(late());
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(screen.getByRole('cell', { name: '您好' })).toBeVisible();
        expect(screen.queryByRole('cell', { name: '退房' })).toBeNull();
        expect(screen.queryByRole('alert')).toBeNull();
      },
    );

    it('clears an error of the page load that arrived during the draft', async () => {
      const user = userEvent.setup();
      let releaseLoad: (response: Response) => void = () => {};
      let releaseDraft: (response: Response) => void = () => {};
      fetchMock
        .mockReturnValueOnce(
          new Promise<Response>((resolve) => {
            releaseLoad = resolve;
          }),
        )
        .mockReturnValueOnce(
          new Promise<Response>((resolve) => {
            releaseDraft = resolve;
          }),
        );
      show();
      await user.click(button());
      await user.click(screen.getByRole('button', { name: 'Thay phụ đề' }));
      releaseLoad(json({}, 503));
      await screen.findByRole('alert');
      releaseDraft(
        json({ lines: [draftLine(0, 1000, '您好')], words: [], issues: [] }),
      );
      await screen.findByText('Đã tạo 1 dòng phụ đề nháp.');
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('keeps the lines and explains a failure', async () => {
      const user = userEvent.setup();
      fetchMock
        .mockResolvedValueOnce(segmented())
        .mockResolvedValueOnce(
          json({ code: 'VIDEO_SUBTITLE_DRAFT_DISABLED' }, 503),
        );
      show();
      await screen.findByText(/^1 từ ·/u);
      await user.click(button());
      await user.click(screen.getByRole('button', { name: 'Thay phụ đề' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Tính năng chưa bật',
      );
      expect(screen.getByLabelText('Chữ Hán dòng 1')).toHaveValue('退房');
      expect(button()).toBeEnabled();
    });
  });

  it('shows the message of a backend error code', async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(segmented())
      .mockResolvedValueOnce(json({ code: 'VIDEO_WORD_TAGS_INVALID' }, 400));
    render(
      <VideoEditor
        latestRevisionId={1}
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
      <VideoEditor
        latestRevisionId={1}
        videoId={41}
        levels={levels}
        initial={initial}
        archived
      />,
    );
    expect(screen.getByLabelText(/Tiêu đề/u)).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Gửi duyệt' })).toBeDisabled();
    expect(
      screen.getByText('Video đã lưu trữ — không thể thay đổi.'),
    ).toBeVisible();
  });
});
