'use client';

import { useSyncExternalStore } from 'react';

import { Icon } from '@/components/ui/icon';
import {
  RECORD_LIMIT_MS,
  recordingClock,
  recordingSupported,
  useRecorder,
} from '@/features/learner-lesson/recording';

/** Proposed copy (PO review, Q473): no score before M7.2. */
export const SHADOW_NOTE =
  'Shadowing chỉ ghi âm để bạn tự nghe lại, chưa chấm điểm phát âm. Tính năng chấm điểm sẽ có sau.';

/**
 * Shadowing (Q473): record the current line for at most 10 seconds and play
 * it back; nothing is scored or uploaded (useRecorder keeps the take in
 * memory). The video is paused while recording so it does not echo.
 */
const noSubscribe = () => () => undefined;

export function VideoShadowing({ onRecord }: { onRecord: () => void }) {
  const recorder = useRecorder(RECORD_LIMIT_MS.sentence);
  // The server cannot tell: render nothing there and decide in the browser (no hydration mismatch).
  const supported = useSyncExternalStore(
    noSubscribe,
    recordingSupported,
    () => false,
  );
  if (!supported) return null;
  const recording = recorder.state === 'recording';

  function record() {
    // aria-disabled, not disabled: keyboard focus stays while the browser asks for the mic.
    if (recorder.requesting) return;
    onRecord();
    void recorder.start();
  }

  return (
    <div className="vid-shadow">
      <div className="vid-tools">
        {recording ? (
          <button
            className="vid-tool"
            type="button"
            aria-pressed="true"
            onClick={recorder.stop}
          >
            <Icon name="mic" />
            Dừng ghi ({recordingClock(recorder.elapsedMs)})
          </button>
        ) : (
          <button
            className="vid-tool"
            type="button"
            aria-disabled={recorder.requesting}
            onClick={record}
          >
            <Icon name={recorder.url ? 'rotate-ccw' : 'mic'} />
            {recorder.url ? 'Ghi âm lại' : 'Shadowing (ghi âm)'}
          </button>
        )}
        {recorder.url && !recording ? (
          <audio className="vid-shadow__take" controls src={recorder.url}>
            <track kind="captions" />
          </audio>
        ) : null}
      </div>
      <p className="vid-fine" aria-live="polite">
        {recorder.state === 'denied'
          ? 'Chưa có quyền dùng micro'
          : recording
            ? `Đang ghi âm ${recordingClock(recorder.elapsedMs)}, tự dừng sau 10 giây.`
            : SHADOW_NOTE}
      </p>
    </div>
  );
}
