import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import type { DictionaryCharacterDetail } from '@/features/learner-dictionary/dictionary-contract';
import { getCharacter } from '@/features/learner-dictionary/dictionary-service';
import { LearnerToastProvider } from '@/features/learner-shell/learner-toast';
import { BackendRequestError, normalizeApiFailure } from '@/lib/api/api-error';

import HanziNotFound from './not-found';
import HanziPage, { generateMetadata } from './page';

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
  useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));
vi.mock('@/features/learner-auth/server-learner-session', () => ({
  getServerLearnerSession: vi.fn(),
}));
vi.mock('@/features/learner-dictionary/dictionary-service', () => ({
  getCharacter: vi.fn(),
}));

const entry = (
  id: number,
  pinyinTone: string,
  vi_: string | null,
  level: string | null,
): DictionaryCharacterDetail['entries'][number] => ({
  id,
  hanzi: '好',
  pinyin: 'hao',
  pinyinTone,
  meanings: [{ en: 'x', vi: vi_ }],
  level,
  audio: null,
});
const hao: DictionaryCharacterDetail = {
  hanzi: '好',
  hanViet: 'hảo, hiếu',
  strokeCount: 6,
  radical: { hanzi: '女', hanViet: 'nữ', strokeCount: 3 },
  strokes: ['M 1 1 Z', 'M 2 2 Z'],
  medians: null,
  strokeSource: {
    code: 'MAKEMEAHANZI_GRAPHICS',
    name: 'Make Me a Hanzi',
    version: 'v',
    license: 'Arphic Public License',
    attribution: 'Make Me a Hanzi',
    referenceUrl: 'https://github.com/skishore/makemeahanzi',
  },
  entries: [
    entry(1, 'hao3', 'tốt', 'HSK1'),
    entry(2, 'hao4', 'thích', 'HSK4'),
    entry(3, 'Hao3', null, null),
  ],
  words: [
    {
      id: 9,
      hanzi: '你好',
      pinyin: 'ni hao',
      pinyinTone: 'ni3 hao3',
      meanings: [{ en: 'hello', vi: 'xin chào' }],
      level: 'HSK1',
    },
  ],
};

const params = (hanzi: string) =>
  Promise.resolve({ hanzi: encodeURIComponent(hanzi) });
const show = async (hanzi = '好') =>
  render(
    <LearnerToastProvider>
      {await HanziPage({ params: params(hanzi) })}
    </LearnerToastProvider>,
  );
const failure = (status: number) =>
  new BackendRequestError(normalizeApiFailure({ status }));

describe('Chi tiết Hán tự page (M3.4d)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getServerLearnerSession).mockResolvedValue({
      state: 'learner',
      user: { id: 1, email: 'a@b.c', role: 'user' },
      token: 'learner-token',
    });
    vi.mocked(getCharacter).mockResolvedValue(hao);
  });

  it('shows the facts of the sample, with every HSK reading, and leaves out Cấu trúc and Cấu tạo', async () => {
    await show();
    expect(getCharacter).toHaveBeenCalledWith('learner-token', '好');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Chi tiết Hán tự 好' }),
    ).toBeInTheDocument();
    const card = screen
      .getByRole('heading', { name: 'Thông tin chữ' })
      .closest('section') as HTMLElement;
    expect(
      Array.from(card.querySelectorAll('dl > div')).map((r) => r.textContent),
    ).toEqual([
      'Pinyinhǎo, hào',
      'Nghĩatốt; thích',
      'Âm Hán Việthảo, hiếu',
      'Bộ thủ女 (nữ) · 3 nét',
      'Số nét6 nét',
      'Cấp độHSK1',
    ]);
    expect(screen.queryByText(/Cấu trúc|Cấu tạo/)).toBeNull();
  });

  it('links the HSK words that contain the character', async () => {
    await show();
    const section = screen
      .getByRole('heading', { name: 'Từ chứa chữ 好' })
      .closest('section') as HTMLElement;
    expect(within(section).getByRole('link')).toHaveAttribute(
      'href',
      '/learn/dictionary/9',
    );
    expect(within(section).getByRole('link')).toHaveTextContent(
      '你好nǐhǎo · xin chào',
    );
  });

  it('credits the stroke data (Q365)', async () => {
    await show();
    expect(
      screen.getByRole('link', { name: /Arphic Public License/ }),
    ).toBeInTheDocument();
  });

  it('hides every row, the board and the list a character has no data for', async () => {
    vi.mocked(getCharacter).mockResolvedValue({
      hanzi: '燚',
      hanViet: null,
      strokeCount: null,
      radical: null,
      strokes: null,
      medians: null,
      strokeSource: null,
      entries: [],
      words: [],
    });
    await show('燚');
    expect(document.querySelectorAll('dl > div')).toHaveLength(0);
    expect(screen.queryByText('Thứ tự nét')).toBeNull();
    expect(screen.queryByText(/Từ chứa chữ/)).toBeNull();
  });

  it.each([['你好'], ['a'], ['%']])(
    'is 404 for %j without asking the API',
    async (raw) => {
      await expect(
        HanziPage({ params: Promise.resolve({ hanzi: raw }) }),
      ).rejects.toThrow('NEXT_NOT_FOUND');
      expect(getCharacter).not.toHaveBeenCalled();
    },
  );

  it('is 404 for an unknown character, goes to sign-in on 401, and rethrows a server error', async () => {
    vi.mocked(getCharacter).mockRejectedValueOnce(failure(404));
    await expect(HanziPage({ params: params('龘') })).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
    vi.mocked(getCharacter).mockRejectedValueOnce(failure(401));
    await expect(HanziPage({ params: params('好') })).rejects.toThrow(
      'NEXT_REDIRECT:/sign-in',
    );
    vi.mocked(getCharacter).mockRejectedValueOnce(failure(503));
    await expect(HanziPage({ params: params('好') })).rejects.toBeInstanceOf(
      BackendRequestError,
    );
  });

  it('names the character in the title, and has a not-found page', async () => {
    expect(await generateMetadata({ params: params('好') })).toEqual({
      title: '好 · Chi tiết Hán tự',
    });
    render(
      <LearnerToastProvider>
        <HanziNotFound />
      </LearnerToastProvider>,
    );
    expect(
      screen.getByRole('heading', { name: 'Không tìm thấy Hán tự' }),
    ).toBeInTheDocument();
  });
});
