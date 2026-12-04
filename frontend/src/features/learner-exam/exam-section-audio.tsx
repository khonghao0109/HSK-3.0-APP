'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  listeningPoint,
  type ListeningClock,
  type ListeningPoint,
} from './exam-listening-clock';

/** Lệch quá ngưỡng này thì nhảy về đúng vị trí theo giờ server. */
const DRIFT_SECONDS = 2;
const TICK_MS = 1_000;
/** Lỗi liên tiếp (không lần nào phát được) trước khi dừng tự xin lại grant. */
const MAX_RECONNECTS = 3;

type Phase = 'loading' | 'playing' | 'blocked' | 'ended' | 'error';

const STATUS: Record<Phase, string> = {
  loading: 'Đang tải phần nghe…',
  playing: 'Đang phát phần nghe',
  blocked:
    'Trình duyệt chặn tự phát. Phần nghe vẫn đang chạy, bấm để nghe từ vị trí hiện tại.',
  ended: 'Phần nghe đã kết thúc',
  error: 'Không tải được âm thanh.',
};

function clockText(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const minutes = String(Math.floor(total / 60)).padStart(2, '0');
  return `${minutes}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * Q387: một file mp3 cho cả phần Nghe, phát liền một lần. Không có nút tua,
 * nghe lại, tốc độ hay tạm dừng; mọi lần (tải lại, mất mạng, hết hạn grant)
 * đều nhảy tới vị trí tính từ giờ server.
 */
export function ExamSectionAudio({
  title,
  clock,
  loadSrc,
  muted = false,
}: {
  title: string;
  clock: ListeningClock;
  /** URL cùng origin từ `media-grants` của lượt thi; mỗi lần gọi lấy grant mới. */
  loadSrc: () => Promise<string | null>;
  /** Đang phát audio riêng của một câu: tắt tiếng nhưng vẫn chạy đúng giờ. */
  muted?: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [phase, setPhaseState] = useState<Phase>('loading');
  const [point, setPoint] = useState<
    (ListeningPoint & { total: number }) | null
  >(null);
  const phaseRef = useRef<Phase>('loading');
  const failuresRef = useRef(0);
  const loadSrcRef = useRef(loadSrc);
  const aliveRef = useRef(true);

  useEffect(() => {
    loadSrcRef.current = loadSrc;
  });

  const setPhase = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhaseState(next);
  }, []);

  /** Vị trí đúng lúc này; null khi chưa có metadata. Đã quá file thì kết thúc. */
  const measure = useCallback((): ListeningPoint | null => {
    const element = audioRef.current;
    if (!element) return null;
    const next = listeningPoint(clock.elapsed(), element.duration);
    if (next === null) return null;
    setPoint({ ...next, total: element.duration });
    if (next.ended && phaseRef.current !== 'ended') {
      setPhase('ended');
      element.pause();
    }
    return next;
  }, [clock, setPhase]);

  const resync = useCallback(() => {
    const element = audioRef.current;
    const next = measure();
    if (!element || next === null || next.ended) return;
    if (Math.abs(element.currentTime - next.position) > DRIFT_SECONDS) {
      element.currentTime = next.position;
    }
  }, [measure]);

  const play = useCallback(() => {
    const element = audioRef.current;
    if (!aliveRef.current) return;
    const next = measure();
    if (!element || next?.ended) return;
    if (next !== null) element.currentTime = next.position;
    void element.play().catch((error: unknown) => {
      if (!aliveRef.current) return;
      // Lỗi nguồn đi qua `onError`; AbortError là do ta vừa đổi `src`.
      if ((error as { name?: string }).name === 'NotAllowedError') {
        setPhase('blocked');
      }
    });
  }, [measure, setPhase]);

  const connect = useCallback(async () => {
    // Ref đổi ngay (pause do đổi `src` không bị coi là trình duyệt tự dừng);
    // state đổi sau await để effect mount không setState đồng bộ.
    phaseRef.current = 'loading';
    await clock.ready();
    if (aliveRef.current) setPhaseState('loading');
    const src = await loadSrcRef.current().catch(() => null);
    const element = audioRef.current;
    if (!aliveRef.current || !element) return;
    if (src === null) {
      setPhase('error');
      return;
    }
    element.src = src;
  }, [clock, setPhase]);

  useEffect(() => {
    aliveRef.current = true;
    const element = audioRef.current;
    void connect();
    const tick = window.setInterval(() => {
      if (phaseRef.current !== 'ended') measure();
    }, TICK_MS);
    const reconnect = () => {
      if (phaseRef.current !== 'error') return;
      failuresRef.current = 0;
      void connect();
    };
    window.addEventListener('online', reconnect);
    return () => {
      aliveRef.current = false;
      window.removeEventListener('online', reconnect);
      window.clearInterval(tick);
      element?.pause();
    };
  }, [connect, measure]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.muted = muted;
  }, [muted]);

  const onError = () => {
    if (phaseRef.current === 'ended' || phaseRef.current === 'error') return;
    failuresRef.current += 1;
    if (failuresRef.current > MAX_RECONNECTS) {
      setPhase('error');
      return;
    }
    // Thường là grant hết hạn giữa file: xin grant mới rồi nhảy đúng vị trí.
    void connect();
  };

  return (
    <section className="ext-listen" aria-label={`Âm thanh ${title}`}>
      <svg className="icon" aria-hidden="true">
        <use href="#i-volume" />
      </svg>
      <p
        className="ext-listen__status"
        aria-live="polite"
        data-testid="listening-status"
      >
        {STATUS[phase]}
      </p>
      {point !== null && phase !== 'ended' ? (
        <p className="ext-listen__time tabular">
          {`Còn lại ${clockText(point.remaining)}`}
        </p>
      ) : null}
      {phase === 'blocked' ? (
        <button
          className="btn btn--navy ext-listen__btn"
          type="button"
          onClick={play}
        >
          Bắt đầu nghe
        </button>
      ) : null}
      {phase === 'error' ? (
        <button
          className="btn btn--outline ext-listen__btn"
          type="button"
          onClick={() => {
            failuresRef.current = 0;
            void connect();
          }}
        >
          Thử lại
        </button>
      ) : null}
      {point !== null ? (
        <progress
          className="ext-listen__progress"
          aria-label="Vị trí phần nghe"
          max={point.total}
          value={point.position}
        />
      ) : null}
      {/* Không `controls`: không có đường tua trong trang. */}
      <audio
        ref={audioRef}
        preload="auto"
        onLoadedMetadata={play}
        onPlaying={() => {
          failuresRef.current = 0;
          setPhase('playing');
          resync();
        }}
        onTimeUpdate={resync}
        onSeeking={resync}
        onRateChange={(event) => {
          if (event.currentTarget.playbackRate !== 1) {
            event.currentTarget.playbackRate = 1;
          }
        }}
        onPause={(event) => {
          // Không có nút tạm dừng: pause đến từ trình duyệt/hệ điều hành.
          if (phaseRef.current === 'playing' && !event.currentTarget.ended) {
            play();
          }
        }}
        onEnded={() => {
          setPhase('ended');
          setPoint((previous) =>
            previous === null
              ? null
              : {
                  ...previous,
                  ended: true,
                  position: previous.total,
                  remaining: 0,
                },
          );
        }}
        onError={onError}
      />
    </section>
  );
}
