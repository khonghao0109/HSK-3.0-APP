'use client';

import { useEffect, useRef, useState } from 'react';

import { Icon } from '@/components/ui/icon';

import { RecordSheet } from './record-sheet';
import { RECORD_LIMIT_MS, useCanRecord, useRecorder } from './recording';
import { SPEECH_RATE } from './speech';
import {
  loadWordStrokes,
  type StrokeCache,
  type WordStrokes,
} from './stroke-data';
import { WritingBoard } from './writing-board';

type Props = {
  /** What Nghe reads and Nói asks for: the word, or the example sentence. */
  hanzi: string;
  pinyin: string | null;
  length: keyof typeof RECORD_LIMIT_MS;
  /** The device has a zh voice (Nghe, Giọng mẫu). */
  voice: boolean;
  speak: (text: string, rate?: number) => void;
  onNext: () => void;
  /** Word cards only: the word "Chấm thanh điệu" scores. */
  wordId?: number;
  /** Word cards only: stroke reads for the unit. Viết shows once every character has strokes. */
  strokeCache?: StrokeCache;
};

/**
 * Thanh đáy của thẻ từ và câu ví dụ (mẫu vu-card, vu-example): Nghe · Nói ·
 * Viết · Tiếp, với bảng ghi âm phía trên. Nói ẩn khi trình duyệt không ghi
 * được; Viết (G2d) chỉ có ở thẻ từ và khi mọi chữ có dữ liệu nét.
 */
export function PracticeBar({
  hanzi,
  pinyin,
  length,
  voice,
  speak,
  onNext,
  wordId,
  strokeCache,
}: Props) {
  const recorder = useRecorder(RECORD_LIMIT_MS[length]);
  const canRecord = useCanRecord();
  const recording = recorder.state === 'recording';
  const [strokes, setStrokes] = useState<WordStrokes | null>(null);
  const [writing, setWriting] = useState(false);
  const writeButton = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!strokeCache) return;
    let live = true;
    void loadWordStrokes(strokeCache, hanzi).then((data) => {
      if (live) setStrokes(data);
    });
    return () => {
      live = false;
    };
  }, [strokeCache, hanzi]);

  const closeWriting = () => {
    setWriting(false);
    requestAnimationFrame(() => writeButton.current?.focus());
  };

  return (
    <div className="g-dock">
      <RecordSheet
        recorder={recorder}
        length={length}
        hanzi={hanzi}
        pinyin={pinyin}
        wordId={wordId}
        onSample={voice ? () => speak(hanzi, SPEECH_RATE) : undefined}
      />

      <div className="g-bar" role="group" aria-label="Luyện từ này">
        {voice && (
          <button
            className="g-tool"
            type="button"
            onClick={() => speak(hanzi, SPEECH_RATE)}
          >
            <span className="g-tool__dot">
              <Icon name="volume" size={24} />
            </span>
            Nghe
          </button>
        )}
        {canRecord && (
          <button
            className="g-tool g-tool--main"
            type="button"
            aria-pressed={recording}
            // Not disabled: focus stays while the browser asks for the mic.
            aria-disabled={recorder.requesting}
            onClick={recording ? recorder.stop : () => void recorder.start()}
          >
            <span className="g-tool__dot">
              <Icon name="mic" size={24} />
            </span>
            Nói
          </button>
        )}
        {strokes && (
          <button
            className="g-tool"
            type="button"
            ref={writeButton}
            aria-haspopup="dialog"
            onClick={() => setWriting(true)}
          >
            <span className="g-tool__dot">
              <Icon name="pencil" size={24} />
            </span>
            Viết
          </button>
        )}
        <button className="g-next" type="button" onClick={onNext}>
          <span className="g-next__dot">
            <Icon name="arrow-right" size={24} />
          </span>
          Tiếp
        </button>
      </div>
      {writing && strokes && (
        <WritingBoard
          hanzi={hanzi}
          pinyin={pinyin}
          data={strokes}
          onClose={closeWriting}
        />
      )}
    </div>
  );
}
