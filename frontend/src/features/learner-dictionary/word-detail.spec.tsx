import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useRouter } from 'next/navigation';

import { LearnerToastProvider } from '@/features/learner-shell/learner-toast';

import { WordDetail, type WordView } from './word-detail';

vi.mock('next/navigation', () => ({
  useRouter: vi.fn(),
}));

const replace = vi.fn();

const xuexi: WordView = {
  id: 11,
  hanzi: '学习',
  traditional: '學習',
  pinyin: 'xuéxí',
  vietnamese: 'học tập; nghiên cứu',
  meanings: ['học tập', 'nghiên cứu'],
  level: 'HSK 1',
  examples: [{ hanzi: '我每天都学习中文。', vi: null }],
  exampleSources: [
    {
      name: 'Từ điển Hán Lộ',
      version: '1.0.0',
      license: null,
      attribution: null,
    },
  ],
  source: {
    name: 'Từ điển Hán Lộ',
    version: '1.0.0',
    license: null,
    attribution: null,
  },
  related: [],
  hanViet: 'học tập',
  characters: [
    {
      hanzi: '学',
      hanViet: 'học',
      strokeCount: 8,
      radical: { hanzi: '子', hanViet: 'tử', strokeCount: 3 },
    },
    {
      hanzi: '习',
      hanViet: 'tập',
      strokeCount: 3,
      radical: { hanzi: '乙', hanViet: 'ất', strokeCount: 1 },
    },
  ],
};

const nihao: WordView = {
  id: 14,
  hanzi: '你好',
  traditional: null,
  pinyin: 'nǐ hǎo',
  vietnamese: null,
  meanings: [],
  level: null,
  examples: [],
  exampleSources: [],
  source: null,
  related: [],
  hanViet: null,
  characters: [
    { hanzi: '你', hanViet: null, strokeCount: null, radical: null },
    { hanzi: '好', hanViet: 'hảo, hiếu', strokeCount: 6, radical: null },
  ],
};

function renderWord(
  word: WordView = xuexi,
  saved = false,
  savedListHref: string | null = null,
) {
  return render(
    <LearnerToastProvider>
      <WordDetail
        word={word}
        initialSaved={saved}
        savedListHref={savedListHref}
      />
    </LearnerToastProvider>,
  );
}

function toasts(): string[] {
  return Array.from(document.querySelectorAll('.toast')).map(
    (toast) => toast.textContent ?? '',
  );
}

function saveButton(): HTMLElement {
  return document.querySelector('.word-save') as HTMLElement;
}

/* M2.10b: two ⋮ buttons exist (mobile app bar, web hero card); the specs
   exercise the mobile one. */
/* M2.10b: the menu exists twice (mobile + web copy); the specs exercise the
   mobile one. */
function menuItem(name: string): HTMLElement {
  const menu = document.getElementById('word-menu');
  if (!menu) throw new Error('missing menu');
  return within(menu as HTMLElement).getByRole('button', { name });
}

function moreButton(): HTMLElement {
  const bar = document.querySelector('.appbar');
  if (!bar) throw new Error('missing app bar');
  const button = Array.from(bar.querySelectorAll('button')).find(
    (candidate) => candidate.getAttribute('aria-label') === 'Tuỳ chọn khác',
  );
  if (!button) throw new Error('missing ⋮ button');
  return button as HTMLElement;
}

async function flush() {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  });
}

const SAVED_LIST = '/learn/dictionary/saved?level=HSK1&q=xue&page=2';

describe('WordDetail', () => {
  it('records the word next to its audio and offers the tone check (M7.2 1b)', async () => {
    const stop = vi.fn();
    vi.stubGlobal(
      'MediaRecorder',
      class {
        state = 'inactive';
        mimeType = 'audio/webm';
        onstop: () => void = () => undefined;
        start() {
          this.state = 'recording';
        }
        stop() {
          this.state = 'inactive';
          this.onstop();
        }
      },
    );
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: async () => ({ getTracks: () => [{ stop }] }),
      },
    });
    vi.stubGlobal('URL', {
      createObjectURL: () => 'blob:take',
      revokeObjectURL: vi.fn(),
    });
    try {
      const { unmount } = renderWord();
      const record = screen.getByRole('button', { name: 'Ghi âm 学习' });
      await act(async () => fireEvent.click(record));
      expect(record).toHaveAttribute('aria-pressed', 'true');
      expect(document.querySelector('.g-sheet__text')?.textContent).toBe(
        'Đọc to 学习 (xuéxí). Tự dừng sau 4,5 giây.',
      );
      fireEvent.click(record);
      expect(stop).toHaveBeenCalledTimes(1);
      expect(
        screen.getByRole('button', { name: 'Chấm thanh điệu' }),
      ).toBeInTheDocument();
      unmount();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('has no record button where the browser cannot record', () => {
    renderWord();
    expect(screen.queryByRole('button', { name: /Ghi âm/u })).toBeNull();
  });

  it('opened from Sổ từ: breadcrumb "Tra từ › Sổ từ" and "Về sổ từ" to the list it came from (Q481)', () => {
    renderWord(xuexi, true, SAVED_LIST);
    const crumbs = screen.getByRole('navigation', { name: 'Đường dẫn' });
    expect(
      within(crumbs)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['Tra từ', '/learn/dictionary'],
      ['Sổ từ', SAVED_LIST],
    ]);
    const back = screen.getAllByRole('link', { name: 'Về sổ từ' });
    // Mobile app bar and web card.
    expect(back).toHaveLength(2);
    for (const link of back) {
      expect(link).toHaveAttribute('href', SAVED_LIST);
    }
    expect(screen.queryByRole('link', { name: /Quay lại/u })).toBeNull();
  });

  it('opened from Sổ từ: back returns to the cached list until the save changes, then loads Sổ từ fresh', async () => {
    const router = vi.mocked(useRouter)();
    const back = vi.mocked(router.back);
    const push = vi.mocked(router.push);
    // jsdom starts with one entry; Sổ từ → word makes two.
    window.history.pushState({}, '', '/learn/dictionary/11?from=saved');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ success: true, data: { saved: false } }),
      ),
    );
    renderWord(xuexi, true, SAVED_LIST);
    // Mobile app bar and web card.
    const backLinks = screen.getAllByRole('link', { name: 'Về sổ từ' });
    for (const link of backLinks) fireEvent.click(link);
    expect(back).toHaveBeenCalledTimes(2);
    expect(push).not.toHaveBeenCalled();

    fireEvent.click(saveButton());
    await flush();
    // Back/forward reuses the cached Sổ từ page (Next 16), which still lists the word.
    for (const link of backLinks) fireEvent.click(link);
    expect(back).toHaveBeenCalledTimes(2);
    expect(push.mock.calls).toEqual([[SAVED_LIST], [SAVED_LIST]]);
  });

  it('opened elsewhere: no Sổ từ crumb, back goes to Tra từ', () => {
    renderWord();
    const crumbs = screen.getByRole('navigation', { name: 'Đường dẫn' });
    expect(within(crumbs).queryByRole('link', { name: 'Sổ từ' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Về sổ từ' })).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Quay lại Tra từ' }),
    ).toHaveAttribute('href', '/learn/dictionary');
  });

  beforeEach(() => {
    vi.mocked(useRouter).mockReturnValue({
      replace,
      back: vi.fn(),
      push: vi.fn(),
    } as never);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('shows the word as in the demo, with every Vietnamese meaning (Q70)', () => {
    const { container } = renderWord();
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).toHaveTextContent('学习');
    expect(h1).toHaveAttribute('lang', 'zh-Hans');
    expect(container.querySelector('.word__py')).toHaveTextContent('xuéxí');
    expect(container.querySelector('.word__vi')).toHaveTextContent(
      'học tập; nghiên cứu',
    );
    expect(container.querySelector('.badge--lv')).toHaveTextContent('HSK 1');
    expect(container.querySelector('.word-ex__cn')).toHaveTextContent(
      '我每天都学习中文。',
    );
    // Q68: no example pinyin or translation lines.
    expect(container.querySelector('.word-ex__py, .word-ex__vi')).toBeNull();
    expect(
      Array.from(container.querySelectorAll('.word-ex footer span')).map(
        (span) => span.textContent,
      ),
    ).toEqual(['Nguồn: Từ điển Hán Lộ · Phiên bản 1.0.0']);
    // Q63, Q66: no aria-pressed on the heart, no speaker.
    const fav = screen.getByRole('button', { name: 'Thêm vào yêu thích' });
    expect(fav).not.toHaveAttribute('aria-pressed');
    expect(
      container.querySelector('.word__say, .m03-say, [data-play]'),
    ).toBeNull();
    expect(saveButton()).toHaveAttribute('aria-pressed', 'false');
    expect(saveButton()).toHaveTextContent('Lưu để ôn');
    expect(saveButton().querySelector('use')).toHaveAttribute(
      'href',
      '#i-heart',
    );
  });

  it('hides the script switch, example and badge when the word has none (Q65, Q68)', () => {
    const { container } = renderWord(nihao);
    expect(container.querySelector('.seg')).toBeNull();
    expect(container.querySelector('.word-ex')).toBeNull();
    expect(container.querySelector('.badge--lv')).toBeNull();
    const vi = container.querySelector('.word__vi');
    expect(vi).toHaveClass('word__vi--none');
    expect(vi).toHaveTextContent('Chưa có nghĩa tiếng Việt');
  });

  it('lists every Vietnamese meaning in order under "Nghĩa" (Q324)', () => {
    renderWord({ ...xuexi, meanings: ['học tập', 'nghiên cứu', 'việc học'] });
    const block = screen.getByRole('region', { name: 'Nghĩa' });
    const list = within(block).getByRole('list');
    expect(list.tagName).toBe('OL');
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['học tập', 'nghiên cứu', 'việc học']);
    // Q324: no usage, note or part of speech; the hero keeps Q70.
    expect(document.querySelector('.word__vi')).toHaveTextContent(
      'học tập; nghiên cứu',
    );
  });

  it('hides "Nghĩa" when the word has no Vietnamese meaning (Q324)', () => {
    renderWord(nihao);
    expect(screen.queryByRole('heading', { name: 'Nghĩa' })).toBeNull();
    expect(document.querySelector('.word-sense')).toBeNull();
  });

  it('the hero is a named region (C1)', () => {
    renderWord();
    const hero = screen.getByRole('region', { name: '学习' });
    expect(hero.tagName).toBe('SECTION');
    expect(hero).toHaveClass('word-web__hero');
  });

  it('the web action card has the heading "Hành động" (B8a)', () => {
    renderWord();
    const heading = screen.getByRole('heading', {
      level: 2,
      name: 'Hành động',
    });
    expect(heading.closest('.word-web__act')).not.toBeNull();
  });

  it('links each character to its Hán tự page, on web and below 1024px (M3.4d, replaces the Q327 toast)', () => {
    renderWord();
    const links = screen.getAllByRole('link', { name: /^Xem chi tiết Hán tự/ });
    expect(
      links.map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['Xem chi tiết Hán tự 学', '/learn/dictionary/hanzi/%E5%AD%A6'],
      ['Xem chi tiết Hán tự 习', '/learn/dictionary/hanzi/%E4%B9%A0'],
      ['Xem chi tiết Hán tự 学', '/learn/dictionary/hanzi/%E5%AD%A6'],
      ['Xem chi tiết Hán tự 习', '/learn/dictionary/hanzi/%E4%B9%A0'],
    ]);
  });

  it('a word of one character has one link without the character, and facts as the sample writes them (M3.4d)', () => {
    renderWord({
      ...xuexi,
      hanzi: '学',
      traditional: null,
      hanViet: 'học',
      characters: xuexi.characters.slice(0, 1),
    });
    const card = screen
      .getByRole('heading', { name: 'Thông tin từ' })
      .closest('section') as HTMLElement;
    expect(
      within(card).getByRole('link', { name: 'Xem chi tiết Hán tự' }),
    ).toBeInTheDocument();
    const rows = Array.from(card.querySelectorAll('dl > div')).map(
      (row) => row.textContent,
    );
    expect(rows.slice(0, 3)).toEqual([
      'Âm Hán Việthọc',
      'Bộ thủ子 (tử) · 3 nét',
      'Số nét8 nét',
    ]);
  });

  it('names the character of each radical and stroke count in a longer word', () => {
    renderWord();
    const facts = document.querySelector('.word-kv dl') as HTMLElement;
    expect(
      Array.from(facts.querySelectorAll('.word-fact')).map(
        (line) => line.textContent,
      ),
    ).toEqual([
      '学: 子 (tử) · 3 nét',
      '习: 乙 (ất) · 1 nét',
      '学: 8 nét',
      '习: 3 nét',
    ]);
  });

  it('offers no Hán tự page for a character without any data', () => {
    renderWord({
      ...xuexi,
      characters: [
        xuexi.characters[0]!,
        { hanzi: '习', hanViet: null, strokeCount: null, radical: null },
      ],
    });
    const links = screen.getAllByRole('link', { name: /Xem chi tiết Hán tự/ });
    expect(new Set(links.map((link) => link.textContent))).toEqual(
      new Set(['Xem chi tiết Hán tự 学']),
    );
  });

  it('hides a fact nobody approved or has data for', () => {
    renderWord(nihao);
    const facts = document.querySelector('.word-kv dl') as HTMLElement;
    expect(within(facts).queryByText('Âm Hán Việt')).toBeNull();
    expect(within(facts).queryByText('Bộ thủ')).toBeNull();
    expect(facts.textContent).toBe('Số nét好: 6 nét');
  });

  it.each([
    ['学', 1],
    ['学习', 2],
    ['一路平安', 4],
    ['中华人民共和', 6],
  ])(
    'sizes the hero %s by its %i characters on one line (Q333)',
    (hanzi, n) => {
      renderWord({ ...xuexi, hanzi, traditional: null });
      expect(screen.getByRole('heading', { level: 1 })).toHaveClass(
        'word__hz',
        `word__hz--n${n}`,
      );
    },
  );

  describe('source attribution (Q196)', () => {
    const cedict = {
      name: 'CC-CEDICT',
      version: '2026-05-04',
      license: 'CC BY-SA 4.0',
      attribution: 'Published by MDBG',
    };
    const DEED = 'https://creativecommons.org/licenses/by-sa/4.0/';

    function asideSource(container: HTMLElement): HTMLElement {
      const dt = Array.from(container.querySelectorAll('dt')).find(
        (term) => term.textContent === 'Nguồn',
      );
      if (!dt?.nextElementSibling) throw new Error('missing Nguồn');
      return dt.nextElementSibling as HTMLElement;
    }

    it('the aside shows the CC-CEDICT attribution and licence link, even without examples', () => {
      const { container } = renderWord({ ...nihao, source: cedict });
      expect(container.querySelector('.word-ex')).toBeNull();
      const dd = asideSource(container);
      expect(dd.textContent).toBe(
        'CC-CEDICT · Published by MDBG · CC BY-SA 4.0 (mở tab mới)',
      );
      const link = within(dd).getByRole('link', { name: /CC BY-SA 4\.0/ });
      expect(link).toHaveAttribute('href', DEED);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      expect(within(link).getByText('(mở tab mới)')).toHaveClass('sr-only');
    });

    it('mobile, where the info card is hidden, credits the source with its licence link', () => {
      const { container } = renderWord({ ...nihao, source: cedict });
      expect(container.querySelector('.word-ex')).toBeNull();
      const line = container.querySelector('.word-src');
      expect(line).toHaveClass('m-only');
      expect(line?.textContent).toBe(
        'Nguồn: CC-CEDICT · Published by MDBG · CC BY-SA 4.0 (mở tab mới)',
      );
      expect(
        within(line as HTMLElement).getByRole('link', {
          name: /CC BY-SA 4\.0/,
        }),
      ).toHaveAttribute('href', DEED);
    });

    it.each([
      ['a null licence', { license: null, attribution: 'Ai đó' }],
      [
        'a descriptive licence',
        {
          license: 'Original content authored for HSK 3.0 APP',
          attribution: 'Nội dung do agent AI soạn nháp',
        },
      ],
    ])(
      'a source with %s shows only its name, no licence or attribution',
      (_, extra) => {
        const { container } = renderWord({
          ...nihao,
          source: { name: 'Kho X', version: '1.0.0', ...extra },
        });
        const dd = asideSource(container);
        expect(dd.textContent).toBe('Kho X');
        expect(within(dd).queryByRole('link')).toBeNull();
      },
    );

    it('the example footer applies the same rule', () => {
      const { container } = renderWord({ ...xuexi, exampleSources: [cedict] });
      const footer = container.querySelector('.word-ex footer') as HTMLElement;
      expect(footer.textContent).toBe(
        'Nguồn: CC-CEDICT · Published by MDBG · CC BY-SA 4.0 (mở tab mới) · Phiên bản 2026-05-04',
      );
      expect(
        within(footer).getByRole('link', { name: /CC BY-SA 4\.0/ }),
      ).toHaveAttribute('href', DEED);
    });
  });

  it('joins several example sources on one footer line (Q-C)', () => {
    const { container } = renderWord({
      ...xuexi,
      examples: [
        { hanzi: '我在学习中文。', vi: null },
        { hanzi: '他在大学学习历史。', vi: null },
      ],
      exampleSources: [
        {
          name: 'Kho câu A',
          version: '2.0.0',
          license: null,
          attribution: null,
        },
        {
          name: 'Kho câu B',
          version: '1.1.0',
          license: null,
          attribution: null,
        },
      ],
    });
    expect(
      Array.from(container.querySelectorAll('.word-ex footer span')).map(
        (span) => span.textContent,
      ),
    ).toEqual(['Nguồn: Kho câu A 2.0.0 · Kho câu B 1.1.0']);
  });

  it('related words: web table with level badge and open links, no speaker (Q-E, Q304)', () => {
    const { container } = renderWord({
      ...xuexi,
      related: [
        {
          id: 31,
          hanzi: '学生',
          pinyin: 'xuésheng',
          vietnamese: 'học sinh',
          level: 'HSK 1',
        },
        {
          id: 32,
          hanzi: '学期',
          pinyin: 'xuéqī',
          vietnamese: null,
          level: null,
        },
      ],
    });
    const block = container.querySelector('.word-rel') as HTMLElement;
    // Q-F: before the example block.
    expect(
      block.compareDocumentPosition(
        container.querySelector('.word-ex') as Node,
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const rows = Array.from(
      block.querySelectorAll('.word-rel__table tbody tr'),
    ).map((tr) =>
      Array.from(tr.querySelectorAll('td')).map((td) => td.textContent),
    );
    expect(rows).toEqual([
      ['学生', 'xuésheng', 'học sinh', 'HSK 1', ''],
      ['学期', 'xuéqī', 'Chưa có nghĩa tiếng Việt', '', ''],
    ]);
    expect(
      within(block)
        .getByRole('link', { name: 'Mở chi tiết 学生' })
        .getAttribute('href'),
    ).toBe('/learn/dictionary/31');
    // Q-E: the mobile list carries no level badge.
    expect(block.querySelector('.word-rel__list .badge')).toBeNull();
    expect(
      container.querySelector('.word__say, .m03-say, [data-play]'),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: /Nghe phát âm/ })).toBeNull();
  });

  it('Phồn thể switches only the headword and its lang (Q68)', () => {
    const { container } = renderWord();
    const simplified = screen.getByRole('button', { name: 'Giản thể' });
    const traditional = screen.getByRole('button', { name: 'Phồn thể' });
    expect(simplified).toHaveAttribute('aria-pressed', 'true');
    expect(traditional).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(traditional);
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).toHaveTextContent('學習');
    expect(h1).toHaveAttribute('lang', 'zh-Hant');
    expect(simplified).toHaveAttribute('aria-pressed', 'false');
    expect(traditional).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('.word-ex__cn')).toHaveTextContent(
      '我每天都学习中文。',
    );

    fireEvent.click(simplified);
    expect(h1).toHaveTextContent('学习');
    expect(h1).toHaveAttribute('lang', 'zh-Hans');
  });

  it('the ⋮ menu opens, closes on an item, outside click and Esc (focus back)', () => {
    renderWord();
    const more = moreButton();
    const menu = document.getElementById('word-menu')!;
    expect(more).toHaveAttribute('aria-controls', 'word-menu');
    expect(menu).toHaveAttribute('hidden');

    fireEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(menu).not.toHaveAttribute('hidden');
    expect(
      Array.from(menu.querySelectorAll('button')).map((b) => b.textContent),
    ).toEqual(['Xem cách viết Hán tự', 'Sao chép từ', 'Báo lỗi nội dung']);
    fireEvent.click(menuItem('Xem cách viết Hán tự'));
    expect(menu).toHaveAttribute('hidden');
    // The focused item vanished with the menu: focus goes back to ⋮.
    expect(more).toHaveFocus();
    expect(vi.mocked(useRouter)().push).toHaveBeenCalledWith(
      '/learn/dictionary/hanzi/%E5%AD%A6',
    );
    expect(toasts()).toEqual([]);

    fireEvent.click(more);
    fireEvent.click(document.body);
    expect(menu).toHaveAttribute('hidden');
    expect(more).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(more);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(menu).toHaveAttribute('hidden');
    expect(more).toHaveFocus();
  });

  it('"Báo lỗi nội dung" reports this word; focus goes back to ⋮ (Q519)', () => {
    for (const name of ['showModal', 'close'] as const) {
      Object.defineProperty(HTMLDialogElement.prototype, name, {
        configurable: true,
        value(this: HTMLDialogElement) {
          this.open = name === 'showModal';
        },
      });
    }
    renderWord();
    const more = moreButton();
    fireEvent.click(more);
    fireEvent.click(menuItem('Báo lỗi nội dung'));
    expect(document.getElementById('word-menu')).toHaveAttribute('hidden');
    expect(
      screen.getByRole('dialog', { name: 'Báo lỗi nội dung' }),
    ).toHaveAccessibleDescription(
      `Nội dung bị lỗi ${xuexi.hanzi} (${xuexi.pinyin})`,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(more).toHaveFocus();
    expect(toasts()).toEqual([]);
  });

  /* M2.10d (F7): the same behaviours for the web hero card's ⋮ copy
     ('.word-web__more' + '#word-menu-web'); both copies render in jsdom, so
     the specs pick them by their web-only selectors. */
  describe('web ⋮ menu (F7)', () => {
    function moreWebButton(): HTMLElement {
      const button = document.querySelector('.word-web__more');
      if (!button) throw new Error('missing web ⋮ button');
      return button as HTMLElement;
    }

    function webMenu(): HTMLElement {
      const menu = document.getElementById('word-menu-web');
      if (!menu) throw new Error('missing web menu');
      return menu as HTMLElement;
    }

    function webMenuItem(name: string): HTMLElement {
      return within(webMenu()).getByRole('button', { name });
    }

    it('opens from the web ⋮ with aria-expanded and aria-controls', () => {
      renderWord();
      const more = moreWebButton();
      const menu = webMenu();
      expect(more).toHaveAttribute('aria-controls', 'word-menu-web');
      expect(more).toHaveAttribute('aria-expanded', 'false');
      expect(menu).toHaveAttribute('hidden');

      fireEvent.click(more);
      expect(menu).not.toHaveAttribute('hidden');
      expect(more).toHaveAttribute('aria-expanded', 'true');
      // The mobile copy follows the shared state but stays out of scope here.
      expect(document.getElementById('word-menu')).not.toHaveAttribute(
        'hidden',
      );
    });

    it('Escape closes the web menu and returns focus to the web ⋮', () => {
      renderWord();
      const more = moreWebButton();
      fireEvent.click(more);
      expect(webMenu()).not.toHaveAttribute('hidden');

      fireEvent.keyDown(document, { key: 'Escape' });
      expect(webMenu()).toHaveAttribute('hidden');
      expect(more).toHaveAttribute('aria-expanded', 'false');
      expect(document.activeElement).toBe(more);
    });

    it('Sao chép từ in the web menu copies and closes the menu', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
      renderWord();
      fireEvent.click(moreWebButton());
      fireEvent.click(webMenuItem('Sao chép từ'));
      await flush();
      expect(webMenu()).toHaveAttribute('hidden');
      expect(writeText).toHaveBeenCalledWith('学习 (xuéxí)');
      expect(toasts()).toEqual(['Đã sao chép 学习 (xuéxí)']);
    });

    it('a click outside closes the web menu', () => {
      renderWord();
      const more = moreWebButton();
      fireEvent.click(more);
      expect(webMenu()).not.toHaveAttribute('hidden');

      fireEvent.click(document.body);
      expect(webMenu()).toHaveAttribute('hidden');
      expect(more).toHaveAttribute('aria-expanded', 'false');
    });
  });

  it('Sao chép từ copies "hanzi (pinyin)" and toasts it (Q67)', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderWord();
    fireEvent.click(moreButton());
    fireEvent.click(menuItem('Sao chép từ'));
    await flush();
    expect(writeText).toHaveBeenCalledWith('学习 (xuéxí)');
    expect(toasts()).toEqual(['Đã sao chép 学习 (xuéxí)']);
  });

  it('a failed copy toasts "Không sao chép được."', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    renderWord();
    fireEvent.click(moreButton());
    fireEvent.click(menuItem('Sao chép từ'));
    await flush();
    expect(toasts()).toEqual(['Không sao chép được.']);
  });

  it('saves with POST, then unsaves with DELETE (Q62)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ success: true, data: { saved: true } }),
      )
      .mockResolvedValueOnce(
        Response.json({ success: true, data: { saved: false } }),
      );
    vi.stubGlobal('fetch', fetchMock);
    renderWord();

    fireEvent.click(saveButton());
    await flush();
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/learner/dictionary/words/11/save',
      { method: 'POST' },
    );
    expect(saveButton()).toHaveAttribute('aria-pressed', 'true');
    expect(saveButton()).toHaveTextContent('Đã lưu');
    expect(saveButton().querySelector('use')).toHaveAttribute(
      'href',
      '#i-check',
    );
    expect(toasts()).toEqual(['Đã lưu 学习 vào sổ từ']);

    fireEvent.click(saveButton());
    await flush();
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/learner/dictionary/words/11/save',
      { method: 'DELETE' },
    );
    expect(saveButton()).toHaveAttribute('aria-pressed', 'false');
    expect(saveButton()).toHaveTextContent('Lưu để ôn');
    expect(toasts()).toContain('Đã bỏ 学习 khỏi sổ từ');
  });

  it('starts saved and ignores a second click while the first is in flight', async () => {
    let answer: (response: Response) => void = () => {};
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    renderWord(xuexi, true);
    expect(saveButton()).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(saveButton());
    fireEvent.click(saveButton());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(saveButton()).not.toBeDisabled();
    answer(Response.json({ success: true, data: { saved: false } }));
    await flush();
    expect(saveButton()).toHaveAttribute('aria-pressed', 'false');
  });

  it('keeps the state and toasts on a failed save', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(null, { status: 503 })),
    );
    renderWord();
    fireEvent.click(saveButton());
    await flush();
    expect(saveButton()).toHaveAttribute('aria-pressed', 'false');
    expect(toasts()).toEqual(['Chưa lưu được. Vui lòng thử lại.']);
  });

  it('goes to sign-in when the save answers 401', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(null, { status: 401 })),
    );
    renderWord();
    fireEvent.click(saveButton());
    await flush();
    expect(replace).toHaveBeenCalledWith('/sign-in');
    expect(toasts()).toEqual([]);
  });
});
