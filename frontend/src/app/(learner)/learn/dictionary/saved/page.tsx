import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { Icon } from '@/components/ui/icon';
import { EmptyState } from '@/components/ui/state';
import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import {
  displayPinyin,
  normalizeSearchQuery,
  NO_VIETNAMESE,
  SEARCH_QUERY_MAX_LENGTH,
} from '@/features/learner-dictionary/dictionary-display';
import { getSavedWords } from '@/features/learner-dictionary/dictionary-service';
import { SavedWordsLoadError } from '@/features/learner-dictionary/saved-words-load-error';
import {
  SAVED_WORD_LEVELS,
  SAVED_WORDS_PATH,
  savedWordLevel,
  savedWordsHref,
  savedWordsPage,
  type SavedWord,
} from '@/features/learner-dictionary/saved-words-values';
import { levelLabel } from '@/features/learner-home/level-label';
import { WordAudioButton } from '@/features/learner-lesson/word-audio-button';
import { LearnerWebTopbar } from '@/features/learner-shell/learner-web-topbar';
import { isAuthFailure } from '@/lib/api/api-error';
import { redirectIfConsentRequired } from '@/lib/api/learner-session-failure';

import './saved-words.css';

export const metadata: Metadata = { title: 'Sổ từ' };

type Search = Record<string, string | string[] | undefined>;

function SavedRow({ word }: { word: SavedWord }) {
  const pinyin = displayPinyin({ pinyin: word.pinyin, pinyinTone: null });
  const level = word.levelCode ? levelLabel(word.levelCode) : null;
  const label = `${word.hanzi} ${pinyin}: ${word.meaningVi ?? NO_VIETNAMESE}`;
  return (
    <li className="sw-row">
      <Link
        className="sw-row__link"
        href={`/learn/dictionary/${word.wordId}?from=saved`}
        prefetch={false}
        aria-label={level ? `${label}, ${level}` : label}
      />
      <span className="sw-row__hz" lang="zh-Hans" aria-hidden="true">
        {word.hanzi}
      </span>
      <span className="sw-row__py" lang="zh-Latn-pinyin" aria-hidden="true">
        {pinyin}
      </span>
      <span
        className={
          word.meaningVi ? 'sw-row__vi' : 'sw-row__vi sw-row__vi--none'
        }
        aria-hidden="true"
      >
        {word.meaningVi ?? NO_VIETNAMESE}
      </span>
      <span className="sw-row__lv">
        {level ? (
          <span className="badge sw-row__badge" aria-hidden="true">
            {level}
          </span>
        ) : null}
      </span>
      <span className="sw-row__say">
        <WordAudioButton audio={word.audio} hanzi={word.hanzi} />
      </span>
    </li>
  );
}

function Shell({
  head,
  children,
}: {
  head?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <>
      <LearnerWebTopbar />
      <header className="appbar m-only">
        <Link
          className="icon-btn"
          href="/learn/dictionary"
          aria-label="Quay lại Tra từ"
        >
          <Icon name="chevron-left" />
        </Link>
        <h1 className="appbar__title">Sổ từ</h1>
      </header>
      <main className="sw-page">
        <nav className="w-crumbs w-only" aria-label="Đường dẫn">
          <Link href="/learn/dictionary">Tra từ</Link>
          <svg className="icon icon--sm" aria-hidden="true">
            <use href="#i-chevron-right" />
          </svg>
          <span aria-current="page">Sổ từ</span>
        </nav>
        <header className="w-pagehead w-only">
          <div>
            <h1 className="w-h1">Sổ từ</h1>
            <p className="w-lead">
              Các từ bạn đã đánh dấu “Lưu để ôn” trong lúc học và tra từ.
            </p>
          </div>
          {head}
        </header>
        {children}
      </main>
    </>
  );
}

/**
 * Sổ từ (Q481, web/saved-words.html, mobile/saved-words.html): the learner's
 * saved public words, newest first, filtered and searched on the server; no
 * unsave button and no "Lọc nâng cao" (no lesson data).
 */
export default async function SavedWordsPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const session = await getServerLearnerSession();
  if (session.state !== 'learner' || !session.token) redirect('/sign-in');
  const search = await searchParams;
  const level = savedWordLevel(search.level);
  const q = normalizeSearchQuery(
    Array.isArray(search.q) ? search.q[0] : search.q,
  );
  const page = savedWordsPage(search.page);

  let list;
  try {
    list = await getSavedWords(session.token, { page, level, q });
  } catch (error: unknown) {
    redirectIfConsentRequired(error, savedWordsHref({ level, q, page }));
    if (isAuthFailure(error)) redirect('/sign-in');
    return (
      <Shell>
        <SavedWordsLoadError />
      </Shell>
    );
  }
  const { total, totalPages } = list.meta;
  if (totalPages > 0 && page > totalPages)
    redirect(savedWordsHref({ level, q, page: totalPages }));
  const filtered = level !== null || q !== null;

  return (
    <Shell
      head={
        <p className="sw-headcount">
          <b>{total}</b> từ đã lưu
        </p>
      }
    >
      <section className="sw-list w-card" aria-labelledby="sw-title">
        <h2 className="w-h3 w-only" id="sw-title">
          Tất cả từ đã lưu
        </h2>
        <div className="sw-mhead m-only">
          <h2 className="sw-mcount">{total} từ</h2>
          <span className="sw-note">Đã lưu gần đây</span>
        </div>
        <div className="sw-toolbar">
          <form
            className="sw-search"
            role="search"
            action={SAVED_WORDS_PATH}
            method="get"
          >
            <Icon name="search" />
            <label className="sr-only" htmlFor="sw-q">
              Tìm trong sổ từ
            </label>
            <input
              id="sw-q"
              className="sw-search__input"
              name="q"
              type="search"
              defaultValue={q ?? ''}
              placeholder="Tìm chữ Hán, pinyin hoặc nghĩa"
              autoComplete="off"
              spellCheck={false}
              maxLength={SEARCH_QUERY_MAX_LENGTH}
            />
            {level ? <input type="hidden" name="level" value={level} /> : null}
          </form>
          <div
            className="sw-chips"
            role="group"
            aria-label="Lọc sổ từ theo cấp HSK"
          >
            {[null, ...SAVED_WORD_LEVELS].map((code) => (
              <Link
                key={code ?? 'all'}
                className="sw-chip"
                href={savedWordsHref({ level: code, q })}
                aria-current={code === level ? 'true' : undefined}
              >
                {code ? levelLabel(code) : 'Tất cả'}
              </Link>
            ))}
          </div>
        </div>
        {list.data.length === 0 ? (
          filtered ? (
            <EmptyState icon="file-question" title="Không tìm thấy kết quả">
              <Link className="btn btn--outline" href={SAVED_WORDS_PATH}>
                Xem tất cả từ đã lưu
              </Link>
            </EmptyState>
          ) : (
            <EmptyState
              icon="heart"
              title="Sổ từ đang trống"
              text="Lưu từ khi học hoặc tra từ để ôn lại sau."
            >
              <Link className="btn btn--primary" href="/learn/dictionary">
                Tra từ
                <Icon name="search" />
              </Link>
            </EmptyState>
          )
        ) : (
          <>
            {/* Column heads of the web table (mẫu .uxb-table); each row
                link announces its own content. */}
            <div className="sw-cols w-only" aria-hidden="true">
              <span>Chữ Hán</span>
              <span>Pinyin</span>
              <span>Nghĩa tiếng Việt</span>
              <span>Cấp</span>
            </div>
            <ul className="sw-rows" aria-label="Danh sách từ đã lưu">
              {list.data.map((word) => (
                <SavedRow key={word.wordId} word={word} />
              ))}
            </ul>
          </>
        )}
        {totalPages > 1 ? (
          <nav className="sw-pager" aria-label="Phân trang sổ từ">
            {page > 1 ? (
              <Link
                className="btn btn--outline"
                href={savedWordsHref({ level, q, page: page - 1 })}
              >
                <Icon name="chevron-left" />
                Trang trước
              </Link>
            ) : null}
            <span className="tabular">
              {page}/{totalPages}
            </span>
            {page < totalPages ? (
              <Link
                className="btn btn--outline"
                href={savedWordsHref({ level, q, page: page + 1 })}
              >
                Trang sau
                <Icon name="chevron-right" />
              </Link>
            ) : null}
          </nav>
        ) : null}
      </section>
    </Shell>
  );
}
