'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';

import { Icon } from '@/components/ui/icon';
import { GLYPH_TRANSFORM } from '@/features/learner-lesson/strokes';
import {
  ToastButton,
  useLearnerToast,
} from '@/features/learner-shell/learner-toast';
import { TOAST_APP_ONLY } from '@/features/learner-shell/learner-toast-messages';

/** One stroke of "Phát hoạt hình" (mẫu mobile/hanzi.html: 800 ms). */
export const STROKE_STEP_MS = 800;

const reducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

const strokeClass = (index: number, current: number) =>
  index + 1 < current
    ? 'is-done'
    : index + 1 === current
      ? 'is-now'
      : 'is-next';

/**
 * Thứ tự nét (M3.4d, mẫu hanzi.html): choose a stroke, step through them, or
 * play them in order; with reduced motion the player shows them all at once.
 * Strokes have no names (Q465). "Luyện tập viết" is an app
 * feature (Q457).
 */
export function HanziStrokes({
  hanzi,
  strokes,
  credit,
  children,
}: {
  hanzi: string;
  strokes: readonly string[];
  credit: ReactNode;
  /** The big character with its pinyin and audio, beside the board on web. */
  children?: ReactNode;
}) {
  const showToast = useLearnerToast();
  const total = strokes.length;
  const [current, setCurrent] = useState(1);
  const [playing, setPlaying] = useState(false);

  const finish = useCallback(() => {
    setPlaying(false);
    setCurrent(total);
    showToast(`Đã phát xong ${total} nét của chữ ${hanzi}`);
  }, [total, hanzi, showToast]);

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      if (current < total && !reducedMotion()) setCurrent(current + 1);
      else finish();
    }, STROKE_STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, current, total, finish]);

  const choose = (stroke: number) => {
    setPlaying(false);
    setCurrent(stroke);
  };

  return (
    <section className="w-card hz-card" aria-labelledby="hz-strokes-title">
      <div className="hz-card__head">
        <div>
          <h2 className="hz-h2" id="hz-strokes-title">
            Thứ tự nét
          </h2>
          <p className="hz-hint w-only">Chạm vào từng nét để xem vị trí.</p>
        </div>
        <ToastButton
          className="btn btn--outline hz-write w-only"
          message={TOAST_APP_ONLY}
        >
          <Icon name="pen-line" />
          Luyện tập viết
          <span className="sr-only"> (Dùng trên app)</span>
        </ToastButton>
      </div>

      <div className="hz-stage">
        <div
          className="hz-board"
          role="img"
          aria-label={`Ô lưới mễ và chữ ${hanzi}, nét ${current} trên ${total}`}
        >
          <svg viewBox="-334 0 1692 1024" aria-hidden="true">
            <path
              className="hz-guide"
              d="M512 0V1024M-334 512H1358M0 0 1024 1024M1024 0 0 1024"
            />
            <g transform={GLYPH_TRANSFORM}>
              {strokes.map((d, index) => (
                <path
                  key={index}
                  className={strokeClass(index, current)}
                  d={d}
                />
              ))}
            </g>
          </svg>
        </div>
        <div className="hz-side">
          {children}
          <p className="hz-count w-only" aria-live="polite">
            Nét <b>{current}</b>/{total}
          </p>
          <div className="hz-side__actions w-only">
            <button
              className="btn btn--outline"
              type="button"
              onClick={() =>
                current < total
                  ? choose(current + 1)
                  : showToast(`Đã hết ${total} nét của chữ này.`)
              }
            >
              <Icon name="chevron-right" />
              Nét tiếp
            </button>
            <button
              className="btn btn--outline"
              type="button"
              onClick={() => {
                choose(1);
                showToast('Đã xoá nét, viết lại từ đầu.');
              }}
            >
              <Icon name="rotate-ccw" />
              Viết lại
            </button>
          </div>
          <div className="hz-acts m-only">
            <button
              className="hz-act"
              type="button"
              aria-pressed={playing}
              onClick={() => {
                if (!playing && reducedMotion()) return finish();
                if (!playing) setCurrent(1);
                setPlaying(!playing);
              }}
            >
              <Icon name={playing ? 'pause' : 'play'} size={24} />
              <span>{playing ? 'Dừng hoạt hình' : 'Phát hoạt hình'}</span>
            </button>
            <ToastButton className="hz-act" message={TOAST_APP_ONLY}>
              <Icon name="pen-line" size={24} />
              <span>Luyện tập viết</span>
              <span className="sr-only"> (Dùng trên app)</span>
            </ToastButton>
          </div>
        </div>
      </div>

      <ol className="hz-thumbs" aria-label={`Danh sách ${total} nét`}>
        {strokes.map((_, index) => (
          <li key={index}>
            <button
              className="hz-thumb"
              type="button"
              aria-pressed={index + 1 === current}
              aria-label={`Nét ${index + 1}`}
              onClick={() => choose(index + 1)}
            >
              <sup aria-hidden="true">{index + 1}</sup>
              <svg viewBox="0 0 1024 1024" aria-hidden="true">
                <g transform={GLYPH_TRANSFORM}>
                  {strokes.slice(0, index + 1).map((d, part) => (
                    <path
                      key={part}
                      className={strokeClass(part, index + 1)}
                      d={d}
                    />
                  ))}
                </g>
              </svg>
            </button>
          </li>
        ))}
      </ol>
      <p className="src-credit">{credit}</p>
    </section>
  );
}
