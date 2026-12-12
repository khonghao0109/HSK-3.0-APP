import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VideoTagPicker } from './video-tag-picker';

const levels = [
  { id: 3, code: 'HSK3' },
  { id: 6, code: 'HSK6' },
];
const pending = {
  hanzi: '甪',
  wordId: null,
  levelId: null,
  levelCode: null,
  pinyin: null,
  meaningVi: null,
  occurrences: 1,
  status: 'pending' as const,
};

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  for (const name of ['showModal', 'close'] as const)
    Object.defineProperty(HTMLDialogElement.prototype, name, {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = name === 'showModal';
      },
    });
});
afterEach(() => vi.unstubAllGlobals());

describe('VideoTagPicker', () => {
  it('picks a public dictionary word and reports its pinyin and meaning (Q467)', async () => {
    const user = userEvent.setup();
    const onTag = vi.fn();
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          data: [
            {
              wordId: 12,
              hanzi: '犰狳',
              pinyin: 'qiúyú',
              meaningVi: 'con tatu',
              levelCode: 'HSK6',
            },
          ],
        }),
      ),
    );
    render(
      <VideoTagPicker
        word={pending}
        tag={undefined}
        levels={levels}
        onTag={onTag}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Gắn từ 甪' }));
    const dialog = screen.getByRole('dialog', { name: 'Gắn từ 甪' });
    expect(
      within(dialog).getByRole('radio', { name: 'Chỉ gắn cấp HSK' }),
    ).toBeDisabled();
    const query = within(dialog).getByLabelText('Tìm từ (chữ Hán hoặc pinyin)');
    await user.clear(query);
    await user.type(query, '犰狳{Enter}');
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/admin/videos/dictionary?q=${encodeURIComponent('犰狳')}`,
      expect.objectContaining({ method: 'GET' }),
    );
    await user.click(
      await within(dialog).findByRole('radio', { name: /犰狳/u }),
    );
    // Q467, checked while the dialog is open: the search box is its only text field.
    expect(
      within(dialog).queryByRole('textbox', { name: /Pinyin|Nghĩa/u }),
    ).toBeNull();
    expect(within(dialog).getAllByRole('textbox')).toHaveLength(1);
    await user.click(within(dialog).getByRole('button', { name: 'Gắn' }));
    expect(onTag).toHaveBeenCalledWith({
      wordId: 12,
      hanzi: '犰狳',
      pinyin: 'qiúyú',
      meaningVi: 'con tatu',
      levelCode: 'HSK6',
    });
  });

  it('adds only a level when segmentation found a Word, and can remove the tag', async () => {
    const user = userEvent.setup();
    const onTag = vi.fn();
    render(
      <VideoTagPicker
        word={{ ...pending, hanzi: '鹈鹕', wordId: 2 }}
        tag={{ levelId: 3, levelCode: 'HSK3' }}
        levels={levels}
        onTag={onTag}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Sửa gắn từ 鹈鹕' }));
    const dialog = screen.getByRole('dialog', { name: 'Gắn từ 鹈鹕' });
    await user.click(
      within(dialog).getByRole('radio', { name: 'Chỉ gắn cấp HSK' }),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Gắn' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Chọn cấp HSK.',
    );
    await user.selectOptions(within(dialog).getByLabelText('Cấp HSK'), '6');
    await user.click(within(dialog).getByRole('button', { name: 'Gắn' }));
    expect(onTag).toHaveBeenLastCalledWith({ levelId: 6, levelCode: 'HSK6' });
    await user.click(screen.getByRole('button', { name: 'Bỏ gắn từ 鹈鹕' }));
    expect(onTag).toHaveBeenLastCalledWith(null);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
