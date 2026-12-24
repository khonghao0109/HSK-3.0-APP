'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import { Icon } from '@/components/ui/icon';
import { ReportContentButton } from '@/features/content-report/report-dialog';
import { levelLabel } from '@/features/learner-home/level-label';

import { VideoShadowing } from './video-shadowing';
import {
  centerScrollTop,
  lineIndexAt,
  recentlyScrolled,
  splitLineTimed,
  thumbChars,
  tokenStateAt,
  videoDuration,
  youtubeWatchUrl,
  type LearnerVideoDetail,
} from './video-values';
import { VideoWords } from './video-words';
import {
  abandonYoutubeApiLoad,
  loadYoutubeApi,
  PLAYER_ERROR_TEXT,
  PLAYER_FAILED,
  PLAYER_STATE,
  playerOptions,
  type YoutubePlayer,
} from './youtube-api';

type Stage = 'idle' | 'loading' | 'ready' | 'failed' | 'blocked';
/** The YouTube onError code behind a 'blocked' stage. */
type ErrorCode = keyof typeof PLAYER_ERROR_TEXT;
type Lang = 'han' | 'pinyin' | 'vi';

const RATES = [0.75, 1, 1.25] as const;
/** The player time is read this often while it plays and the tab is visible. */
const TICK_MS = 200;
/** A jump from inside the looped line to this far past its end is a scrub, not playback running on. */
const LOOP_GRACE_MS = 1000;
/** One limit for the iframe_api load and the wait for onReady. */
const LOAD_TIMEOUT_MS = 15_000;
const rateLabel = (rate: number) => `${String(rate).replace('.', ',')}×`;

/** Space plays or pauses unless focus is on something that takes keys itself. */
function ownsSpace(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest(
        'input, textarea, select, button, a, audio, [role="button"]',
      ) !== null)
  );
}

/**
 * M3.8b player. Before "Phát video" the stage is a facade: no request to
 * Google (khảo sát §2.1, Q473). Pressing it loads the IFrame API and builds
 * the player on youtube-nocookie; the subtitle follows the player time.
 */
export function VideoPlayer({ video }: { video: LearnerVideoDetail }) {
  const [stage, setStage] = useState<Stage>('idle');
  const [errorCode, setErrorCode] = useState<ErrorCode | null>(null);
  const [playing, setPlaying] = useState(false);
  const [timeMs, setTimeMs] = useState(0);
  const [rate, setRate] = useState(1);
  const [rates, setRates] = useState<readonly number[]>(RATES);
  const [lang, setLang] = useState<Lang>('han');
  const [loopLine, setLoopLine] = useState<number | null>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YoutubePlayer | null>(null);
  const lastReadMs = useRef(0);
  const attemptRef = useRef(0);
  const timeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const linesRef = useRef<HTMLOListElement>(null);
  const userScrolledAt = useRef(-Infinity);
  const duration = videoDuration(video.subtitleDurationMs);
  const watchUrl = youtubeWatchUrl(video.youtubeVideoId);
  const index = lineIndexAt(video.lines, timeMs);
  const line = index >= 0 ? video.lines[index] : undefined;
  const tokens = useMemo(
    () =>
      line
        ? splitLineTimed(
            line,
            video.words.map((word) => word.hanzi),
          )
        : [],
    [line, video.words],
  );

  // Q574: the line being played goes to the middle of the lines box, unless the learner just scrolled it.
  useEffect(() => {
    const box = linesRef.current;
    const item = box?.children[index];
    if (!box || !(item instanceof HTMLElement)) return;
    if (recentlyScrolled(userScrolledAt.current, Date.now())) return;
    // Only the box scrolls (scrollIntoView would move the page too); videos.css makes it smooth unless motion is reduced.
    box.scrollTop = centerScrollTop({
      itemTop: item.offsetTop,
      itemHeight: item.offsetHeight,
      viewHeight: box.clientHeight,
      contentHeight: box.scrollHeight,
    });
  }, [index]);

  useEffect(
    () => () => {
      clearTimeout(timeoutRef.current);
      playerRef.current?.destroy();
    },
    [],
  );

  // Read the time only while playing and visible; a hidden tab stops reading.
  useEffect(() => {
    if (!playing) return;
    const read = () => {
      const player = playerRef.current;
      if (!player || document.visibilityState !== 'visible') return;
      const now = Math.round(player.getCurrentTime() * 1000);
      const looped = loopLine === null ? undefined : video.lines[loopLine];
      const before = lastReadMs.current;
      lastReadMs.current = now;
      if (looped && now >= looped.endMs) {
        // From inside the line to far past it is a scrub: end the loop, keep the scrub.
        const scrubbed =
          before < looped.endMs && now >= looped.endMs + LOOP_GRACE_MS;
        if (!scrubbed) {
          player.seekTo(looped.startMs / 1000, true);
          lastReadMs.current = looped.startMs;
          return;
        }
        setLoopLine(null);
      }
      setTimeMs(now);
    };
    // Time ran on while hidden: take it as the new baseline, not as a scrub.
    const onVisible = () => {
      const player = playerRef.current;
      if (!player || document.visibilityState !== 'visible') return;
      lastReadMs.current = Math.round(player.getCurrentTime() * 1000);
      read();
    };
    const timer = setInterval(read, TICK_MS);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [playing, loopLine, video.lines]);

  useEffect(() => {
    if (stage !== 'ready') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== ' ' || ownsSpace(event.target)) return;
      event.preventDefault();
      if (playing) playerRef.current?.pauseVideo();
      else playerRef.current?.playVideo();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [stage, playing]);

  async function start() {
    const attempt = ++attemptRef.current;
    setStage('loading');
    clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => {
      // A stalled network would otherwise leave the facade spinning: drop this try.
      attemptRef.current += 1;
      abandonYoutubeApiLoad();
      playerRef.current?.destroy();
      playerRef.current = null;
      setStage('failed');
    }, LOAD_TIMEOUT_MS);
    try {
      const yt = await loadYoutubeApi();
      if (attempt !== attemptRef.current) return;
      const frame = mountRef.current;
      if (!frame) return;
      // The API replaces its element with the iframe: give it one React does not own.
      const mount = document.createElement('div');
      frame.replaceChildren(mount);
      playerRef.current = new yt.Player(mount, {
        ...playerOptions(video.youtubeVideoId, window.location.origin),
        events: {
          onReady: (event) => {
            if (attempt !== attemptRef.current) return;
            clearTimeout(timeoutRef.current);
            setStage('ready');
            // shortcut: unloadModule('captions') is not in the IFrame API reference (cc_load_policy only forces
            // captions on; onApiChange is documented as firing on module load); called here and again in
            // onApiChange, since YouTube loads captions after playback starts. If YouTube drops it, the
            // viewer's own caption setting shows over our lines again.
            event.target.unloadModule?.('captions');
            const available = event.target.getAvailablePlaybackRates();
            setRates(RATES.filter((value) => available.includes(value)));
            event.target.playVideo();
          },
          onStateChange: (event) => {
            // Buffering is playback waiting for data: Space must pause it, not resume.
            setPlaying(
              event.data === PLAYER_STATE.playing ||
                event.data === PLAYER_STATE.buffering,
            );
            setTimeMs(Math.round(event.target.getCurrentTime() * 1000));
          },
          onApiChange: (event) => event.target.unloadModule?.('captions'),
          onPlaybackRateChange: (event) => setRate(event.data),
          onError: (event) => {
            // A known code is final (retrying does not help); anything else keeps the network failure.
            clearTimeout(timeoutRef.current);
            if (event.data in PLAYER_ERROR_TEXT) {
              setErrorCode(event.data);
              setStage('blocked');
            } else setStage('failed');
          },
        },
      });
    } catch {
      if (attempt !== attemptRef.current) return;
      clearTimeout(timeoutRef.current);
      setStage('failed');
    }
  }

  function seek(lineIndex: number) {
    const target = video.lines[lineIndex];
    if (!target || !playerRef.current) return;
    playerRef.current.seekTo(target.startMs / 1000, true);
    setTimeMs(target.startMs);
    lastReadMs.current = target.startMs;
    if (loopLine !== null) setLoopLine(lineIndex);
  }

  function markUserScroll() {
    userScrolledAt.current = Date.now();
  }

  function changeRate(value: number) {
    playerRef.current?.setPlaybackRate(value);
    setRate(value);
  }

  const ready = stage === 'ready';
  return (
    <main className="vidp-body">
      <section className="vidp-left" aria-labelledby="video-title">
        <div
          className="vid-stage"
          role="group"
          aria-label="Khung phát video"
          data-stage={stage}
        >
          <div className="vid-stage__frame" ref={mountRef} />
          {stage === 'idle' || stage === 'loading' ? (
            <>
              <span
                className="vid-stage__char"
                aria-hidden="true"
                lang="zh-Hans"
              >
                {thumbChars(video)}
              </span>
              <button
                className="vid-stage__play"
                type="button"
                aria-label="Phát video"
                disabled={stage === 'loading'}
                onClick={() => void start()}
              >
                <Icon name="play" size={32} />
              </button>
              <span className="vid-stage__label">Video YouTube</span>
              {duration ? (
                <span className="vid-stage__time tabular">{duration}</span>
              ) : null}
            </>
          ) : null}
          {stage === 'failed' || stage === 'blocked' ? (
            <div className="vid-stage__error" role="alert">
              <p>
                {stage === 'blocked' && errorCode !== null
                  ? PLAYER_ERROR_TEXT[errorCode]
                  : PLAYER_FAILED}
              </p>
              {stage === 'failed' ? (
                <button
                  className="btn btn--primary"
                  type="button"
                  onClick={() => void start()}
                >
                  Thử lại
                </button>
              ) : null}
              {watchUrl ? (
                <a
                  className="btn btn--outline"
                  href={watchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Mở trên YouTube
                </a>
              ) : null}
            </div>
          ) : null}
        </div>

        <section className="vid-subs w-card" aria-labelledby="subs-title">
          <div className="vid-row">
            <h2 className="w-h3" id="subs-title">
              Phụ đề
            </h2>
            <div
              className="vid-seg"
              role="group"
              aria-label="Chọn dòng phụ đề chính"
            >
              {(
                [
                  ['han', 'Hán'],
                  ['pinyin', 'Pinyin'],
                  ['vi', 'Việt'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={lang === key}
                  onClick={() => setLang(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div
            className="vid-subline-group"
            aria-live="polite"
            data-testid="video-subtitle"
          >
            <p
              className={`vid-subline vid-subline__cn${lang === 'han' ? ' is-on' : ''}`}
              lang="zh-Hans"
            >
              {line
                ? // Q572: only data-karaoke changes per token, so the live region is not read again;
                  // a new line replaces every span, so the whole line is read.
                  tokens.map((token, tokenIndex) => (
                    <span
                      key={`${index}-${tokenIndex}`}
                      data-karaoke={tokenStateAt(token, line, timeMs)}
                    >
                      {token.text}
                    </span>
                  ))
                : '—'}
            </p>
            <p
              className={`vid-subline vid-subline__py${lang === 'pinyin' ? ' is-on' : ''}`}
              lang="zh-Latn-pinyin"
            >
              {line?.pinyin ?? '—'}
            </p>
            <p
              className={`vid-subline vid-subline__vi${lang === 'vi' ? ' is-on' : ''}`}
            >
              {line?.meaningVi ?? '—'}
            </p>
          </div>
          <p className="vid-fine">
            Cả 3 dòng phụ đề luôn hiện; nút chọn làm nổi dòng tương ứng.
          </p>
        </section>

        <div className="vid-tools">
          <button
            className="vid-tool"
            type="button"
            aria-pressed={loopLine !== null}
            disabled={!ready || (loopLine === null && index < 0)}
            onClick={() => setLoopLine(loopLine === null ? index : null)}
          >
            <Icon name="repeat" />
            Lặp câu
          </button>
          <div className="vid-seg" role="group" aria-label="Tốc độ phát video">
            {RATES.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={rate === value}
                disabled={!ready || !rates.includes(value)}
                onClick={() => changeRate(value)}
              >
                {rateLabel(value)}
              </button>
            ))}
          </div>
          <span className="vid-fine" aria-live="polite">
            Tốc độ {rateLabel(rate)}
          </span>
        </div>
        <VideoShadowing onRecord={() => playerRef.current?.pauseVideo()} />

        <section className="vid-lines w-card" aria-labelledby="lines-title">
          <h2 className="w-h3" id="lines-title">
            Các câu trong video
          </h2>
          {/* Q574: a box of its own that scrolls; focusable so the keyboard can scroll it. */}
          <ol
            className="vid-lines__list"
            ref={linesRef}
            tabIndex={0}
            aria-labelledby="lines-title"
            onWheel={markUserScroll}
            onTouchMove={markUserScroll}
            onKeyDown={markUserScroll}
          >
            {video.lines.map((entry, lineIndex) => (
              <li key={`${entry.startMs}-${lineIndex}`}>
                <button
                  className="vid-lines__item"
                  type="button"
                  aria-current={lineIndex === index ? 'true' : undefined}
                  aria-label={`Phát từ câu ${lineIndex + 1}: ${entry.hanzi}`}
                  disabled={!ready}
                  onClick={() => seek(lineIndex)}
                >
                  <span className="tabular">
                    {videoDuration(entry.startMs)}
                  </span>
                  <span lang="zh-Hans">{entry.hanzi}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      </section>
      <aside className="vidp-right" aria-labelledby="video-title">
        <h1 className="vid-title" id="video-title">
          {video.title}
        </h1>
        <p className="vid-meta">
          <span className="badge badge--success">
            {levelLabel(video.level.code)}
          </span>
          {video.channel ? <span>{video.channel}</span> : null}
        </p>
        <VideoWords words={video.words} line={line} />
        <ReportContentButton
          target={{ targetType: 'video', targetId: video.id }}
          label={video.title}
        />
      </aside>
    </main>
  );
}
