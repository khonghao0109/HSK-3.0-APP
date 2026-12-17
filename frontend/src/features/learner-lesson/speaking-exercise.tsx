'use client';

import { type RefObject, useEffect, useRef, useState } from 'react';

import { Icon } from '@/components/ui/icon';

import './learner-speaking.css';
import type { PlayerMedia } from './lesson-player-model';
import { ListeningExercise, type ListeningSpeed } from './listening-exercise';
import { NOTE_LOCAL } from './record-sheet';
import {
  RECORD_LIMIT_MS,
  recordingClock,
  useCanRecord,
  useRecorder,
} from './recording';

/** Copy approved in Q534; the recording line is Q477's. */
export const SPEAKING_MESSAGES = {
  play: 'Phát câu mẫu',
  record: 'Ghi âm',
  stop: 'Dừng ghi',
  again: 'Ghi lại',
  mine: 'Nghe bạn đọc',
  next: 'Tiếp tục',
  saving: 'Đang lưu…',
  skip: 'Không nói được lúc này',
  done: 'Đã xong',
  doneText: 'Bài này không chấm điểm.',
  idle: 'Nghe câu mẫu rồi ghi âm giọng của bạn, tối đa 10 giây.',
  recording: (clock: string) => `Đang ghi âm ${clock}, tự dừng sau 10 giây.`,
  recorded: (clock: string) =>
    `Đã ghi xong ${clock}. Bấm “Nghe bạn đọc” để tự so với câu mẫu.`,
  againFailed: 'Không ghi lại được. Bản ghi trước vẫn còn.',
  blocked:
    'Không ghi âm được: trình duyệt chưa cho phép hoặc máy không có micro. Bấm “Không nói được lúc này” để học tiếp.',
} as const;

/** `blocked`: no take and no way to make one, so only the skip button is left. */
export type SpeakingStatus = 'ready' | 'blocked';

/**
 * speaking_repeat (Q531, Q533): the listening audio row, then one recording
 * the learner replays to compare. The take stays in the page (useRecorder);
 * the player only learns that there is one.
 */
export function SpeakingExercise({
  prompt,
  referenceText,
  media,
  locked,
  headingRef,
  speed,
  onSpeedChange,
  onStatus,
}: {
  prompt: string;
  referenceText: string | null;
  media: PlayerMedia;
  locked: boolean;
  headingRef: RefObject<HTMLHeadingElement | null>;
  speed: ListeningSpeed;
  onSpeedChange: (speed: ListeningSpeed) => void;
  onStatus: (status: SpeakingStatus) => void;
}) {
  const T = SPEAKING_MESSAGES;
  const recorder = useRecorder(RECORD_LIMIT_MS.sentence);
  const { state, stop, url } = recorder;
  // The server cannot tell; assume yes so the page does not flash "blocked".
  const canRecord = useCanRecord(true);
  const mineRef = useRef<HTMLAudioElement>(null);
  const lockedRef = useRef(locked);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const [replaying, setReplaying] = useState(false);
  const recording = state === 'recording';
  const denied = state === 'denied';
  const blocked = !canRecord || (denied && !url);

  useEffect(() => {
    if (state === 'recorded') onStatus('ready');
    else if (blocked) onStatus('blocked');
  }, [blocked, onStatus, state]);

  // The record button is gone: keep focus next to the reason.
  useEffect(() => {
    if (denied && blocked && !lockedRef.current) statusRef.current?.focus();
  }, [blocked, denied]);

  // `recording` too: the microphone may be granted only after the skip.
  useEffect(() => {
    lockedRef.current = locked;
    if (locked && recording) stop();
  }, [locked, recording, stop]);

  const message = (elapsedMs: number) => {
    const clock = recordingClock(elapsedMs);
    if (recording) return T.recording(clock);
    if (state === 'recorded') return T.recorded(clock);
    if (locked) return '';
    if (blocked) return T.blocked;
    return denied ? T.againFailed : T.idle;
  };
  // Every 5 seconds: a message a second would pile up in a screen reader.
  const spokenMs = recording
    ? Math.floor(recorder.elapsedMs / 5000) * 5000
    : recorder.elapsedMs;
  const record = () => {
    if (locked) return;
    // The take must not keep playing into the permission prompt or the new take.
    mineRef.current?.pause();
    setReplaying(false);
    if (recording) stop();
    else void recorder.start();
  };
  const playMine = () => {
    const audio = mineRef.current;
    if (!audio) return;
    audio.currentTime = 0;
    // A refused play leaves the button there to press again.
    audio.play().catch(() => undefined);
  };

  return (
    <ListeningExercise
      prompt={prompt}
      media={media}
      headingRef={headingRef}
      speed={speed}
      onSpeedChange={onSpeedChange}
      playLabel={T.play}
      quiet={recording || replaying}
      note={
        referenceText && (
          <p className="sp-ref cn" lang="zh-Hans">
            {referenceText}
          </p>
        )
      }
    >
      <div className="sp-take">
        {!blocked && (
          <button
            className="btn btn--outline"
            type="button"
            // Not disabled: focus stays while the browser asks for the mic.
            aria-disabled={locked || recorder.requesting || undefined}
            onClick={record}
          >
            <Icon name={url && !recording ? 'rotate-ccw' : 'mic'} />
            {recording ? T.stop : url ? T.again : T.record}
          </button>
        )}
        {url && !recording && (
          <>
            <button
              className="btn btn--outline"
              type="button"
              onClick={playMine}
            >
              <Icon name="play" />
              {T.mine}
            </button>
            <audio
              ref={mineRef}
              src={url}
              onPlay={() => setReplaying(true)}
              onPause={() => setReplaying(false)}
            />
          </>
        )}
      </div>
      <p
        className="sp-status"
        ref={statusRef}
        tabIndex={-1}
        data-testid="speaking-status"
      >
        {message(recorder.elapsedMs)}
      </p>
      {/* Blocked is read by the focus above, idle is on the page already. */}
      <p className="sr-only" aria-live="polite" data-testid="speaking-live">
        {recording || state === 'recorded' || (denied && url)
          ? message(spokenMs)
          : ''}
      </p>
      {!blocked && (
        <p className="sp-note">
          <Icon name="lock" size={16} />
          {NOTE_LOCAL}
        </p>
      )}
    </ListeningExercise>
  );
}
