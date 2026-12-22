import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';

import { Icon } from '@/components/ui/icon';
import { LearnerBackButton } from '@/features/learner-auth/learner-back-button';
import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import {
  allVietnamese,
  displayPinyin,
  firstVietnamese,
  NO_VIETNAMESE,
} from '@/features/learner-dictionary/dictionary-display';
import { getCharacter } from '@/features/learner-dictionary/dictionary-service';
import { HanziStrokes } from '@/features/learner-dictionary/hanzi-strokes';
import {
  hanziHref,
  parseHanziParam,
  radicalText,
} from '@/features/learner-dictionary/hanzi-values';
import { StrokeCredit } from '@/features/learner-lesson/stroke-credit';
import { WordAudioButton } from '@/features/learner-lesson/word-audio-button';
import { ToastButton } from '@/features/learner-shell/learner-toast';
import { TOAST_COMING_SOON } from '@/features/learner-shell/learner-toast-messages';
import { LearnerWebTopbar } from '@/features/learner-shell/learner-web-topbar';
import { BackendRequestError, isAuthFailure } from '@/lib/api/api-error';
import { redirectIfConsentRequired } from '@/lib/api/learner-session-failure';

import './hanzi-detail.css';

const TITLE = 'Chi tiết Hán tự';
const readCharacter = cache(getCharacter);

type Params = Promise<{ hanzi: string }>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const hanzi = parseHanziParam((await params).hanzi);
  return { title: hanzi ? `${hanzi} · ${TITLE}` : TITLE };
}

/**
 * Chi tiết Hán tự (M3.4d, web/hanzi.html from 1024px, mobile/hanzi.html below).
 * "Cấu trúc" and "Cấu tạo" of the samples have no data source (Q494) and are
 * left out, as is any row without data.
 */
export default async function HanziPage({ params }: { params: Params }) {
  const hanzi = parseHanziParam((await params).hanzi);
  if (hanzi === null) notFound();
  const session = await getServerLearnerSession();
  if (session.state !== 'learner' || !session.token) redirect('/sign-in');

  let character;
  let authFailed = false;
  try {
    character = await readCharacter(session.token, hanzi);
  } catch (error) {
    redirectIfConsentRequired(error, hanziHref(hanzi));
    if (isAuthFailure(error)) authFailed = true;
    else if (!(error instanceof BackendRequestError && error.status === 404))
      throw error;
  }
  if (authFailed) redirect('/sign-in');
  if (!character) notFound();

  // A character may be several words (好 hǎo, hào): the HSK readings, or the first one when none is in HSK.
  const hsk = character.entries.filter((entry) => entry.level !== null);
  const readings = hsk.length > 0 ? hsk : character.entries.slice(0, 1);
  const main = readings[0];
  const pinyin = [...new Set(readings.map(displayPinyin))].join(', ');
  const vietnamese = allVietnamese(readings.flatMap((r) => r.meanings));
  const level = main?.level ?? null;
  const spoken = readings.find((r) => r.audio)?.audio;
  const audio = spoken ? { mediaId: spoken.mediaId } : null;
  const { strokes, medians, strokeSource, radical, strokeCount, hanViet } =
    character;
  const facts = [
    { key: 'hv', label: 'Âm Hán Việt', value: hanViet },
    {
      key: 'radical',
      label: 'Bộ thủ',
      value: radical ? (
        <>
          <span lang="zh-Hans">{radical.hanzi}</span> {radicalText(radical)}
        </>
      ) : null,
    },
    {
      key: 'strokes',
      label: 'Số nét',
      value: strokeCount === null ? null : `${strokeCount} nét`,
    },
  ].filter((fact) => fact.value !== null);

  return (
    <>
      <LearnerWebTopbar />
      <header className="appbar m-only">
        <LearnerBackButton
          fallbackHref="/learn/dictionary"
          ariaLabel="Quay lại"
        />
        <p className="appbar__title">{TITLE}</p>
        <div className="appbar__end">
          <ToastButton
            className="icon-btn"
            aria-label={`Lưu chữ ${hanzi} vào yêu thích`}
            message={TOAST_COMING_SOON}
          >
            <Icon name="star" />
          </ToastButton>
        </div>
      </header>
      <main className="hz-page">
        <header className="w-pagehead hz-pagehead">
          <div>
            <nav className="w-crumbs w-only" aria-label="Đường dẫn">
              <Link href="/learn/dictionary">Tra từ</Link>
              <Icon name="chevron-right" size={16} />
              <span aria-current="page">
                Hán tự <span lang="zh-Hans">{hanzi}</span>
              </span>
            </nav>
            <h1 className="w-h1">
              <span className="hz-h1__text">{TITLE}</span>{' '}
              <span className="hz-h1__char" lang="zh-Hans">
                {hanzi}
              </span>
            </h1>
            <p className="w-lead w-only">
              Thứ tự nét và các từ thường gặp chứa chữ{' '}
              <span lang="zh-Hans">{hanzi}</span>.
            </p>
          </div>
          <div className="hz-head__info m-only">
            {pinyin ? (
              <div className="hz-head__py">
                <span lang="zh-Latn-pinyin">{pinyin}</span>
                <WordAudioButton audio={audio} hanzi={hanzi} />
              </div>
            ) : null}
            {vietnamese || level ? (
              <div className="hz-head__mean">
                {vietnamese ? <p>{vietnamese}</p> : <span />}
                {level ? (
                  <span className="badge badge--neutral">{level}</span>
                ) : null}
              </div>
            ) : null}
            {facts.length > 0 ? (
              <dl className="hz-meta">
                {facts.map((fact) => (
                  <div key={fact.key}>
                    <dt>{fact.label}</dt>
                    <dd>{fact.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </div>
          <ToastButton
            className="icon-btn w-only"
            aria-label={`Lưu chữ ${hanzi} vào yêu thích`}
            message={TOAST_COMING_SOON}
          >
            <Icon name="star" />
          </ToastButton>
        </header>

        <div className={strokes ? 'hz-grid' : 'hz-grid hz-grid--one'}>
          {strokes ? (
            <HanziStrokes
              key={hanzi}
              hanzi={hanzi}
              strokes={strokes}
              medians={medians}
              credit={
                strokeSource ? (
                  <StrokeCredit
                    source={{
                      ...strokeSource,
                      attribution:
                        strokeSource.attribution ?? strokeSource.name,
                    }}
                  />
                ) : null
              }
            >
              <p className="hz-side__char w-only" lang="zh-Hans">
                {hanzi}
              </p>
              {pinyin ? (
                <div className="hz-side__py w-only">
                  <span lang="zh-Latn-pinyin">{pinyin}</span>
                  <WordAudioButton audio={audio} hanzi={hanzi} />
                </div>
              ) : null}
            </HanziStrokes>
          ) : null}

          <div className="hz-aside">
            <section
              className="w-card hz-info w-only"
              aria-labelledby="hz-info-title"
            >
              <h2 className="hz-h3" id="hz-info-title">
                Thông tin chữ
              </h2>
              <dl className="wword-info">
                {pinyin ? (
                  <div>
                    <dt>Pinyin</dt>
                    <dd lang="zh-Latn-pinyin">{pinyin}</dd>
                  </div>
                ) : null}
                {vietnamese ? (
                  <div>
                    <dt>Nghĩa</dt>
                    <dd>{vietnamese}</dd>
                  </div>
                ) : null}
                {facts.map((fact) => (
                  <div key={fact.key}>
                    <dt>{fact.label}</dt>
                    <dd>{fact.value}</dd>
                  </div>
                ))}
                {level ? (
                  <div>
                    <dt>Cấp độ</dt>
                    <dd>{level}</dd>
                  </div>
                ) : null}
              </dl>
            </section>
            {character.words.length > 0 ? (
              <section
                className="w-card hz-words"
                aria-labelledby="hz-words-title"
              >
                <h2 className="hz-h3" id="hz-words-title">
                  Từ chứa chữ <span lang="zh-Hans">{hanzi}</span>
                </h2>
                <ul>
                  {character.words.map((word) => (
                    <li key={word.id}>
                      <Link href={`/learn/dictionary/${word.id}`}>
                        <span className="hz-words__hz" lang="zh-Hans">
                          {word.hanzi}
                        </span>
                        <small>
                          <span lang="zh-Latn-pinyin">
                            {displayPinyin(word)}
                          </span>
                          {' · '}
                          {firstVietnamese(word.meanings) ?? NO_VIETNAMESE}
                        </small>
                        <Icon name="chevron-right" size={16} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        </div>
      </main>
    </>
  );
}
