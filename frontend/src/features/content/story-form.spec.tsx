import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { contentConflictMessage } from '@/features/admin-shell/admin-labels';

import { StoryForm } from './story-form';
import type { StoryFormInitial } from './story-values';

const router = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const levels = [
  { id: 1, code: 'HSK1' },
  { id: 3, code: 'HSK3' },
];
const lessons = [
  { id: 11, levelId: 1, title: 'Bài HSK1' },
  { id: 31, levelId: 3, title: 'Bài HSK3' },
];

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  for (const fn of Object.values(router)) fn.mockClear();
});

afterEach(() => vi.unstubAllGlobals());

function sentBody(): Record<string, unknown> {
  const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  return JSON.parse(String(init.body)) as Record<string, unknown>;
}

function fillInfo() {
  fireEvent.change(screen.getByLabelText(/^Tiêu đề/u), {
    target: { value: '  Lần đầu đến Bắc Kinh ' },
  });
  fireEvent.change(screen.getByLabelText(/^Cấp HSK/u), {
    target: { value: '3' },
  });
  fireEvent.change(screen.getByLabelText(/^Thứ tự/u), {
    target: { value: '3' },
  });
  fireEvent.change(screen.getByLabelText(/^Slug/u), {
    target: { value: 'lan-dau-den-bac-kinh' },
  });
}

const edited: StoryFormInitial = {
  title: 'Truyện cũ',
  levelId: 1,
  lessonId: 11,
  orderIndex: 2,
  slug: 'truyen-cu',
  blocks: [
    { type: 'text', value: '旧文本' },
    { type: 'paragraph', hanzi: '一', pinyin: 'yī', meaningVi: 'Một' },
    { type: 'paragraph', hanzi: '二', pinyin: '', meaningVi: '' },
  ],
};

describe('StoryForm (M5.4, Q458)', () => {
  it('creates a story with two paragraphs and opens it', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ success: true, data: { story: { id: 9 } } }),
    );
    render(<StoryForm mode="create" levels={levels} lessons={lessons} />);
    fillInfo();
    fireEvent.change(screen.getByLabelText(/^Chữ Hán đoạn 1/u), {
      target: { value: '小明去北京。' },
    });
    fireEvent.change(screen.getByLabelText(/^Pinyin đoạn 1/u), {
      target: { value: 'Xiǎomíng qù Běijīng.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm đoạn' }));
    fireEvent.change(screen.getByLabelText(/^Chữ Hán đoạn 2/u), {
      target: { value: '他很高兴。' },
    });
    fireEvent.change(screen.getByLabelText(/^Nghĩa tiếng Việt đoạn 2/u), {
      target: { value: 'Cậu ấy rất vui.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo truyện' }));

    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith('/admin/content/stories/9'),
    );
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/admin/content/stories');
    expect(init.method).toBe('POST');
    expect(sentBody()).toEqual({
      title: 'Lần đầu đến Bắc Kinh',
      levelId: 3,
      lessonId: null,
      orderIndex: 3,
      slug: 'lan-dau-den-bac-kinh',
      content: [
        {
          type: 'paragraph',
          hanzi: '小明去北京。',
          pinyin: 'Xiǎomíng qù Běijīng.',
        },
        {
          type: 'paragraph',
          hanzi: '他很高兴。',
          meaningVi: 'Cậu ấy rất vui.',
        },
      ],
    });
  });

  it('only lists lessons of the chosen level', () => {
    render(<StoryForm mode="create" levels={levels} lessons={lessons} />);
    fireEvent.change(screen.getByLabelText(/^Cấp HSK/u), {
      target: { value: '1' },
    });
    const lesson = screen.getByLabelText(/^Bài học/u);
    expect(lesson).toHaveTextContent('Bài HSK1');
    expect(lesson).not.toHaveTextContent('Bài HSK3');
  });

  it('blocks submit when a paragraph has no hanzi or the slug is invalid', () => {
    render(<StoryForm mode="create" levels={levels} lessons={lessons} />);
    fillInfo();
    fireEvent.click(screen.getByRole('button', { name: 'Tạo truyện' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Đoạn 1: vui lòng nhập chữ Hán.',
    );
    expect(screen.getByLabelText(/^Chữ Hán đoạn 1/u)).toHaveFocus();

    fireEvent.change(screen.getByLabelText(/^Chữ Hán đoạn 1/u), {
      target: { value: '你好' },
    });
    fireEvent.change(screen.getByLabelText(/^Slug/u), {
      target: { value: 'Sai Slug' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo truyện' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Slug chỉ gồm chữ cái thường, chữ số và dấu gạch ngang',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('moves and removes paragraphs, keeping a legacy text block untouched', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ success: true, data: { idempotent: false } }),
    );
    render(
      <StoryForm
        mode="edit"
        storyId={9}
        levels={levels}
        lessons={lessons}
        initial={edited}
      />,
    );
    expect(screen.getByLabelText(/^Văn bản đoạn 1/u)).toHaveValue('旧文本');
    expect(
      screen.getByRole('button', { name: 'Đưa đoạn 1 lên' }),
    ).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Đưa đoạn 3 lên' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xoá đoạn 3' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu bản sửa' }));

    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe('/api/admin/content/stories/9/revisions');
    expect(sentBody()).toEqual({
      title: 'Truyện cũ',
      levelId: 1,
      lessonId: 11,
      orderIndex: 2,
      slug: 'truyen-cu',
      content: [
        { type: 'text', value: '旧文本' },
        { type: 'paragraph', hanzi: '二' },
      ],
    });
  });

  it('shows the Vietnamese 409 message and a read-only archived form', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json(
        { success: false, error: { code: 'CONTENT_UNIQUE_CONFLICT' } },
        { status: 409 },
      ),
    );
    const { unmount } = render(
      <StoryForm
        mode="edit"
        storyId={9}
        levels={levels}
        lessons={lessons}
        initial={edited}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Lưu bản sửa' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      contentConflictMessage('CONTENT_UNIQUE_CONFLICT'),
    );
    unmount();

    render(
      <StoryForm
        mode="edit"
        storyId={9}
        levels={levels}
        lessons={lessons}
        initial={edited}
        archived
      />,
    );
    expect(screen.getByText('Truyện đã lưu trữ, chỉ xem.')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Lưu bản sửa' }),
    ).not.toBeInTheDocument();
  });

  it('maps the story publish conflicts to Vietnamese', () => {
    expect(contentConflictMessage('STORY_LEVEL_NOT_PUBLISHED')).toBe(
      'Cấp độ của truyện chưa xuất bản nên chưa thể xuất bản truyện.',
    );
    expect(contentConflictMessage('STORY_LESSON_LEVEL_MISMATCH')).toBe(
      'Bài học đã chọn không thuộc cấp độ của truyện.',
    );
  });
});
