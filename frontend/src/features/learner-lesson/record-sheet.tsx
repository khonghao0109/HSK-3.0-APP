'use client';

import { useRef } from 'react';

import { Icon } from '@/components/ui/icon';
import {
  canCheckTones,
  PronunciationCheck,
} from '@/features/learner-pronunciation/pronunciation-check';

import { RECORD_LIMIT_MS, recordingClock, type useRecorder } from './recording';

const LIVE = {
  idle: '',
  recording: 'Đang ghi âm',
  recorded: 'Đã ghi xong. Bấm Bạn đọc để so với giọng mẫu.',
  denied: 'Chưa có quyền dùng micro',
} as const;

export const NOTE_LOCAL =
  'Bản ghi chỉ nằm trên máy này, không gửi đi và mất khi rời màn hình.';
/** Draft copy (M7.2 1b), waiting for the PO. */
const NOTE_CHECK =
  'Bản ghi chỉ nằm trên máy này, trừ khi bạn bấm Chấm thanh điệu; khi đó bản ghi được gửi để chấm rồi bỏ ngay.';

/**
 * Bảng ghi âm của Nói (mẫu vu-card), dùng ở bài từ vựng và trang chi tiết từ.
 * Đặt trong `.lu-flow`: style của bảng nằm ở learner-lesson-units.css.
 */
export function RecordSheet({
  recorder,
  length,
  hanzi,
  pinyin,
  wordId,
  onSample,
}: {
  recorder: ReturnType<typeof useRecorder>;
  length: keyof typeof RECORD_LIMIT_MS;
  hanzi: string;
  pinyin: string | null;
  /** The recorded text is this word: offers "Chấm thanh điệu". */
  wordId?: number;
  /** Plays Giọng mẫu; absent without a zh voice. */
  onSample?: () => void;
}) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const { state } = recorder;
  const seconds = String(RECORD_LIMIT_MS[length] / 1000).replace('.', ',');
  const checkable = wordId !== undefined && canCheckTones(hanzi);
  const playMine = () => {
    if (!recorder.url) return;
    audio.current?.pause();
    audio.current = new Audio(recorder.url);
    void audio.current.play();
  };

  return (
    <>
      {state === 'recording' && (
        <div className="g-sheet">
          <p className="g-sheet__title">
            <span className="g-recdot" aria-hidden="true" />
            Đang ghi âm{' '}
            <span className="g-time">{recordingClock(recorder.elapsedMs)}</span>
            <span className="sr-only">{`, tối đa ${seconds} giây`}</span>
          </p>
          <div className="g-meter" aria-hidden="true">
            {Array.from({ length: 10 }, (_, at) => (
              <i key={at} />
            ))}
          </div>
          <p className="g-sheet__text">
            Đọc to <span lang="zh-Hans">{hanzi}</span>
            {pinyin ? ` (${pinyin})` : ''}. Tự dừng sau {seconds} giây.
          </p>
          <button
            className="g-btn g-btn--block"
            type="button"
            onClick={recorder.stop}
          >
            <Icon name="pause" />
            Dừng ghi
          </button>
        </div>
      )}
      {state === 'recorded' && (
        <div className="g-sheet">
          <p className="g-sheet__title">
            <Icon name="check-circle" />
            Đã ghi xong
          </p>
          <p className="g-sheet__text">
            Nghe giọng mẫu rồi nghe bạn đọc để tự so.
          </p>
          <div className="g-compare">
            {onSample && (
              <button
                className="g-btn g-btn--ghost"
                type="button"
                onClick={onSample}
              >
                <Icon name="volume" />
                Giọng mẫu
              </button>
            )}
            <button
              className="g-btn g-btn--ghost"
              type="button"
              onClick={playMine}
            >
              <Icon name="play" />
              Bạn đọc
            </button>
          </div>
          {checkable && recorder.blob && (
            <PronunciationCheck wordId={wordId} blob={recorder.blob} />
          )}
          <button
            className="g-btn g-btn--ghost g-btn--block"
            type="button"
            aria-disabled={recorder.requesting}
            onClick={() => void recorder.start()}
          >
            <Icon name="rotate-ccw" />
            Ghi lại
          </button>
          <p className="g-sheet__note">
            <Icon name="lock" />
            {checkable ? NOTE_CHECK : NOTE_LOCAL}
          </p>
        </div>
      )}
      {state === 'denied' && (
        <div className="g-sheet" role="alert">
          <p className="g-sheet__title">
            <Icon name="alert-triangle" />
            Chưa có quyền dùng micro
          </p>
          <p className="g-sheet__text">
            Bấm biểu tượng ổ khoá cạnh địa chỉ trang, cho phép Micro, rồi thử
            lại. Bạn vẫn học tiếp được mà không cần ghi âm.
          </p>
          <button
            className="g-btn g-btn--ghost g-btn--block"
            type="button"
            aria-disabled={recorder.requesting}
            onClick={() => void recorder.start()}
          >
            <Icon name="refresh" />
            Thử lại
          </button>
        </div>
      )}
      <p className="sr-only" role="status" aria-live="polite">
        {LIVE[state]}
      </p>
    </>
  );
}
