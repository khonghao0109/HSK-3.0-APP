import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { contentConflictMessage } from '@/features/admin-shell/admin-labels';

import { WordForm } from './word-form';
import {
  wordFormInitial,
  wordInitialFrom,
  type WordFormInitial,
} from './word-values';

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

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  for (const fn of Object.values(router)) fn.mockClear();
});

afterEach(() => vi.unstubAllGlobals());

function sentCall(): { url: string; body: Record<string, unknown> } {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  return {
    url,
    body: JSON.parse(String(init.body)) as Record<string, unknown>,
  };
}

function type(label: RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

const edited: WordFormInitial = {
  hanzi: '学生',
  traditional: '學生',
  pinyin: 'xue sheng',
  pinyinTone: 'xue2 sheng5',
  hanViet: 'học sinh',
  levelIds: [1],
  meanings: [
    { meaningVi: 'học sinh', meaningEn: 'student', partOfSpeech: 'n' },
    { meaningVi: '', meaningEn: 'pupil', partOfSpeech: '' },
  ],
};

describe('WordForm (M5.4, Q460)', () => {
  it('creates a word with two meanings and opens it', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ success: true, data: { word: { id: 9 } } }),
    );
    render(<WordForm mode="create" levels={levels} />);
    type(/^Chữ Hán/u, ' 旅行 ');
    type(/^Pinyin \*/u, 'lǚxíng');
    type(/^Pinyin số thanh/u, ' LU:3 xing2 ');
    fireEvent.click(screen.getByRole('checkbox', { name: 'HSK 3' }));
    type(/^Nghĩa tiếng Việt 1/u, ' du lịch ');
    fireEvent.click(screen.getByRole('button', { name: 'Thêm nghĩa' }));
    type(/^Nghĩa tiếng Anh 2/u, 'to travel');
    type(/^Từ loại 2/u, 'v');
    fireEvent.click(screen.getByRole('button', { name: 'Tạo từ' }));

    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith('/admin/words/9'),
    );
    expect(sentCall()).toEqual({
      url: '/api/admin/content/words',
      body: {
        hanzi: '旅行',
        traditional: null,
        pinyin: 'lǚxíng',
        pinyinTone: 'lu:3 xing2',
        hanViet: null,
        levelIds: [3],
        meanings: [
          { meaningVi: 'du lịch', meaningEn: null, partOfSpeech: null },
          { meaningVi: null, meaningEn: 'to travel', partOfSpeech: 'v' },
        ],
      },
    });
  });

  it('blocks submit on a missing field, an empty meaning row or a bad tone', () => {
    render(<WordForm mode="create" levels={levels} />);
    const submit = screen.getByRole('button', { name: 'Tạo từ' });

    fireEvent.click(submit);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Vui lòng nhập chữ Hán.',
    );
    expect(screen.getByLabelText(/^Chữ Hán/u)).toHaveFocus();

    type(/^Chữ Hán/u, '旅行');
    fireEvent.click(submit);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Vui lòng nhập pinyin.',
    );

    type(/^Pinyin \*/u, 'lvxing');
    type(/^Pinyin số thanh/u, 'xue22');
    fireEvent.click(submit);
    expect(screen.getByRole('alert')).toHaveTextContent(/^Pinyin số thanh/u);
    expect(screen.getByLabelText(/^Pinyin số thanh/u)).toHaveAttribute(
      'aria-invalid',
      'true',
    );

    type(/^Pinyin số thanh/u, '');
    fireEvent.click(submit);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Nghĩa 1: nhập nghĩa tiếng Việt hoặc tiếng Anh.',
    );
    expect(screen.getByLabelText(/^Nghĩa tiếng Việt 1/u)).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('removes meaning rows down to none and caps them at 20', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ success: true, data: { word: { id: 5 } } }),
    );
    render(
      <WordForm mode="edit" wordId={5} levels={levels} initial={edited} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Xoá nghĩa 1' }));
    expect(screen.getByLabelText(/^Nghĩa tiếng Anh 1/u)).toHaveValue('pupil');
    fireEvent.click(screen.getByRole('button', { name: 'Xoá nghĩa 1' }));
    expect(screen.queryByLabelText(/^Nghĩa tiếng Anh 1/u)).toBeNull();

    const add = screen.getByRole('button', { name: 'Thêm nghĩa' });
    for (let i = 0; i < 20; i += 1) fireEvent.click(add);
    expect(add).toBeDisabled();
    for (let i = 20; i >= 1; i -= 1) {
      fireEvent.click(screen.getByRole('button', { name: `Xoá nghĩa ${i}` }));
    }

    fireEvent.click(screen.getByRole('button', { name: 'Lưu bản sửa' }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(sentCall().url).toBe('/api/admin/content/words/5/revisions');
    expect(sentCall().body).toMatchObject({
      hanzi: '学生',
      traditional: '學生',
      pinyin: 'xue sheng',
      pinyinTone: 'xue2 sheng5',
      hanViet: 'học sinh',
      levelIds: [1],
      meanings: [],
    });
  });

  it('shows source meanings and levels read-only with their source', () => {
    render(
      <WordForm
        mode="edit"
        wordId={5}
        levels={levels}
        initial={{ ...edited, meanings: [] }}
        sourceMeanings={[
          {
            id: 70,
            meaningVi: null,
            meaningEn: 'student; schoolchild',
            partOfSpeech: null,
            source: 'cc-cedict',
          },
        ]}
        sourceLevels={[{ levelId: 3, code: 'HSK3', source: 'hsk-2012' }]}
      />,
    );
    const source = screen.getByRole('region', { name: 'Từ nguồn dữ liệu' });
    expect(source).toHaveTextContent('student; schoolchild');
    expect(source).toHaveTextContent('cc-cedict');
    expect(source).toHaveTextContent('HSK 3');
    expect(source).toHaveTextContent('hsk-2012');
    expect(source.querySelectorAll('input, textarea')).toHaveLength(0);
    expect(screen.queryByDisplayValue('student; schoolchild')).toBeNull();
  });

  it('maps 409 duplicate word and other conflicts to Vietnamese', async () => {
    render(
      <WordForm mode="edit" wordId={5} levels={levels} initial={edited} />,
    );
    fetchMock.mockResolvedValueOnce(
      Response.json(
        { success: false, error: { code: 'CONTENT_UNIQUE_CONFLICT' } },
        { status: 409 },
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Lưu bản sửa' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Đã có từ cùng chữ Hán và pinyin. Mở từ đó để sửa thay vì tạo trùng.',
    );

    fetchMock.mockResolvedValueOnce(
      Response.json(
        { success: false, error: { code: 'CONTENT_ARCHIVED' } },
        { status: 409 },
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Lưu bản sửa' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        contentConflictMessage('CONTENT_ARCHIVED'),
      ),
    );

    fetchMock.mockResolvedValueOnce(
      Response.json({ success: false, error: {} }, { status: 404 }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Lưu bản sửa' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Cấp HSK đã chọn không còn tồn tại. Tải lại trang rồi thử lại.',
      ),
    );
  });

  it('is read-only when archived', () => {
    render(
      <WordForm
        mode="edit"
        wordId={5}
        levels={levels}
        initial={edited}
        archived
      />,
    );
    expect(screen.getByText('Từ đã lưu trữ, chỉ xem.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Lưu bản sửa' })).toBeNull();
  });
});

describe('wordInitialFrom (prefill)', () => {
  it('turns a snapshot or currentSnapshot into form values', () => {
    expect(
      wordInitialFrom({
        hanzi: '学生',
        traditional: null,
        pinyin: 'xue sheng',
        pinyinTone: null,
        hanViet: null,
        levelIds: [3, 1],
        meanings: [
          { meaningVi: null, meaningEn: 'student', partOfSpeech: null },
        ],
      }),
    ).toEqual({
      hanzi: '学生',
      traditional: '',
      pinyin: 'xue sheng',
      pinyinTone: '',
      hanViet: '',
      levelIds: [3, 1],
      meanings: [{ meaningVi: '', meaningEn: 'student', partOfSpeech: '' }],
    });
  });

  it('returns null for an unknown shape', () => {
    expect(wordInitialFrom(null)).toBeNull();
    expect(wordInitialFrom({ hanzi: '学', pinyin: 'xue' })).toBeNull();
    expect(
      wordInitialFrom({
        hanzi: '学',
        pinyin: 'xue',
        levelIds: ['1'],
        meanings: [],
      }),
    ).toBeNull();
  });
});

describe('wordFormInitial (chọn nguồn prefill)', () => {
  const snap = (hanzi: string) => ({
    hanzi,
    pinyin: 'xue',
    levelIds: [],
    meanings: [],
  });

  it('falls back to currentSnapshot when the word has no revision (CC-CEDICT)', () => {
    expect(
      wordFormInitial({ revisions: [], currentSnapshot: snap('学') })?.hanzi,
    ).toBe('学');
  });

  it('prefers the latest revision snapshot over the live currentSnapshot', () => {
    expect(
      wordFormInitial({
        revisions: [{ snapshot: snap('新') }, { snapshot: snap('旧') }],
        currentSnapshot: snap('学'),
      })?.hanzi,
    ).toBe('新');
  });
});
