/**
 * Nói (web recording.ts, Q385/Q386): record on the phone and play it back. A take leaves the phone only when the
 * learner presses "Chấm thanh điệu" (`ui/tone-check.tsx`, M7.2).
 * The mic is asked for only when the learner presses Nói; one take at a time, deleted when recording
 * again, when the step or screen is left, and swept at app start if the app was killed first.
 * Docs: https://docs.expo.dev/versions/v58.0.0/sdk/audio/
 */
import { getRecordingPermissionsAsync, RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { useLessonAudio } from './lesson-audio';
import { deleteTake, PLAYBACK_MODE, RECORDING_MODE, sweepRecordings } from './recordings';

/**
 * Q-G10: 10 s for an example sentence. A word ends at 4.25 s: the server refuses a take over 5 s (A.17), and the
 * tick and the native stop come after the limit (up to 0.35 s later, iOS Simulator).
 */
export const RECORD_LIMIT_MS = { word: 4250, sentence: 10_000 } as const;
export type RecordLength = keyof typeof RECORD_LIMIT_MS;

const TICK_MS = 250;

/**
 * Q412: why the app wants the mic, the sentence iOS shows in its own dialog (`microphonePermission` of expo-audio in
 * app.json, a test keeps the two equal). Android's dialog has the app's name only, so the app says it first.
 */
export const MIC_WHY = 'Hán Lộ dùng micro để bạn ghi lại giọng đọc và nghe lại trên máy. Bản ghi chỉ được gửi đi để chấm thanh điệu khi bạn bấm Chấm và đã đồng ý.';

/** Elapsed time as the mockup shows it: "0:03". */
export function recordingClock(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** `denied`: no mic permission. `failed`: allowed, but the phone could not record. */
export type RecorderState = 'idle' | 'recording' | 'recorded' | 'denied' | 'failed';
type Phase = 'idle' | 'asking' | 'preparing' | 'recording' | 'stopping';

const quietly = (task: () => Promise<unknown>) => task().then(() => undefined, () => undefined);
const closeMic = () => quietly(() => setAudioModeAsync(PLAYBACK_MODE));
/** The recorder's file ("" on Android before a prepare); null once it is released with the screen. */
function fileOf(recorder: { uri: string | null }): string | null {
  try {
    return recorder.uri;
  } catch {
    return null;
  }
}

/** Takes left by a run of the app that was killed (Q386). The recorder is never prepared: it only says where takes go. */
export function useSweepLeftoverTakes(): void {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  useEffect(() => sweepRecordings(fileOf(recorder)), [recorder]);
}

export type PracticeRecorder = ReturnType<typeof usePracticeRecorder>;

/** `keepOnRetry` (Q534): the take before stays until the next recording has really begun. */
export function usePracticeRecorder(limitMs: number, { keepOnRetry = false }: { keepOnRetry?: boolean } = {}) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const { stop: silence, playFile, holdMic } = useLessonAudio();
  const [state, setState] = useState<RecorderState>('idle');
  const [elapsedMs, setElapsedMs] = useState(0);
  // The finished take, for "Chấm thanh điệu"; null once it is deleted.
  const [uri, setUri] = useState<string | null>(null);
  const phase = useRef<Phase>('idle');
  // Bumped by whatever abandons a start or a take, so late native answers are dropped.
  const run = useRef(0);
  const take = useRef<string | null>(null);
  // The last file the recorder named: it tells the sweep where takes are written.
  const named = useRef<string | null>(null);
  const ticker = useRef<ReturnType<typeof setInterval> | null>(null);
  const release = useRef<(() => void) | null>(null);
  const ending = useRef<Promise<void> | null>(null);
  const opening = useRef<Promise<void>>(Promise.resolve());
  // Q412: the answer to "why the mic" on Android, while it is on screen.
  const [explaining, setExplaining] = useState(false);
  const answer = useRef<((go: boolean) => void) | null>(null);

  const endTicking = useCallback(() => {
    if (ticker.current !== null) clearInterval(ticker.current);
    ticker.current = null;
  }, []);

  const freeMic = useCallback(() => {
    release.current?.();
    release.current = null;
  }, []);

  const forget = useCallback(() => {
    if (take.current) deleteTake(take.current);
    take.current = null;
    setUri(null);
    sweepRecordings(named.current);
  }, []);

  /** Ends the recording and keeps the take. */
  const stop = useCallback((): Promise<void> => {
    if (phase.current !== 'recording') return ending.current ?? Promise.resolve();
    phase.current = 'stopping';
    endTicking();
    const mine = run.current;
    ending.current = (async () => {
      let written = true;
      try {
        // Android resolves even when it could not write the take: its answer then has no url.
        const answer: unknown = await recorder.stop();
        if (typeof answer === 'object' && answer !== null && !('url' in answer)) written = false;
      } catch {
        written = false;
      }
      await closeMic();
      if (mine !== run.current) return;
      ending.current = null;
      phase.current = 'idle';
      freeMic();
      if (written) setUri(take.current);
      else forget();
      setState(written ? 'recorded' : 'failed');
    })();
    return ending.current;
  }, [endTicking, forget, freeMic, recorder]);

  /** Throws the take away, finished or not. */
  const discard = useCallback(() => {
    const was = phase.current;
    // A "why the mic" still open is left unanswered: nothing is asked.
    answer.current?.(false);
    const uri = take.current;
    run.current += 1;
    phase.current = 'idle';
    ending.current = null;
    endTicking();
    freeMic();
    forget();
    if (was === 'recording' || was === 'stopping') {
      void quietly(async () => recorder.stop()).then(async () => {
        if (uri) deleteTake(uri);
        await closeMic();
      });
    }
    setElapsedMs(0);
    setState('idle');
  }, [endTicking, forget, freeMic, recorder]);

  /** Before any sound, or the writing board: a recording ends and is kept; a mic still opening stays shut. */
  const finish = useCallback(async () => {
    if (phase.current !== 'asking' && phase.current !== 'preparing') await stop();
    else if (keepOnRetry && take.current) {
      answer.current?.(false);
      run.current += 1;
      phase.current = 'idle';
      freeMic();
    } else discard();
  }, [discard, freeMic, keepOnRetry, stop]);

  const start = useCallback(async () => {
    if (phase.current !== 'idle') return;
    phase.current = 'asking';
    const mine = (run.current += 1);
    const dropped = () => mine !== run.current;
    // The sound stops first: it may be the take that is about to be deleted.
    silence();
    release.current = holdMic(finish);
    named.current = fileOf(recorder) || named.current;
    const kept = keepOnRetry ? take.current : null;
    if (kept) setState('recorded');
    else {
      forget();
      setElapsedMs(0);
      setState('idle');
    }
    // Q412: Android says why before the system asks (iOS's own dialog says it): never asked yet, or refused once
    // while Android may still ask (C1, M7.5b). Refused for good, Android asks nothing: the Settings sheet says it.
    if (Platform.OS === 'android') {
      const why = await getRecordingPermissionsAsync().then((held) => !held.granted && held.canAskAgain, () => true);
      if (dropped()) return;
      if (why) {
        const go = await new Promise<boolean>((resolve) => {
          answer.current = resolve;
          setExplaining(true);
        });
        answer.current = null;
        setExplaining(false);
        if (dropped()) return;
        if (!go) {
          phase.current = 'idle';
          freeMic();
          return;
        }
      }
    }
    const granted = await requestRecordingPermissionsAsync().then((held) => held.granted, () => false);
    if (dropped()) return;
    if (!granted) {
      phase.current = 'idle';
      freeMic();
      setState('denied');
      return;
    }
    phase.current = 'preparing';
    /** Drops what an interrupted or failed start left behind. */
    const clearUp = async () => {
      const uri = fileOf(recorder);
      // Resets a prepared recorder: Android refuses to prepare it twice.
      await quietly(async () => recorder.stop());
      // An unprepared recorder still names the take before.
      if (uri && uri !== kept) deleteTake(uri);
      // Left meanwhile: the kept take is gone and this recorder can no longer name its file.
      else if (!kept || take.current !== kept) sweepRecordings(named.current);
      await closeMic();
    };
    const open = async () => {
      if (dropped()) return;
      try {
        await setAudioModeAsync(RECORDING_MODE);
        if (!dropped()) await recorder.prepareToRecordAsync();
        if (dropped()) return await clearUp();
        recorder.record();
        take.current = recorder.uri;
        named.current = recorder.uri;
      } catch {
        await clearUp();
        if (dropped()) return;
        phase.current = 'idle';
        freeMic();
        if (!kept) forget();
        setState('failed');
        return;
      }
      if (kept) {
        deleteTake(kept);
        setUri(null);
        setElapsedMs(0);
      }
      phase.current = 'recording';
      setState('recording');
      const began = Date.now();
      ticker.current = setInterval(() => {
        const ms = Date.now() - began;
        setElapsedMs(Math.min(ms, limitMs));
        if (ms >= limitMs) void stop();
      }, TICK_MS);
    };
    // One start at a time on the shared recorder: an abandoned one may still be undoing its own.
    opening.current = opening.current.then(open, open);
    await opening.current;
  }, [finish, forget, freeMic, holdMic, keepOnRetry, limitMs, recorder, silence, stop]);

  const play = useCallback(() => {
    if (take.current) playFile(take.current);
  }, [playFile]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      // Only leaving the app ends a take. iOS sends "inactive" for its own permission dialog, and it arrives after the
      // grant, once the recording has begun (Simulator, C3 M7.5b): as Control Center, it ends nothing (as exam audio).
      if (next !== 'background') return;
      // The permission dialog itself sends Android to the background: asking is left alone.
      if (phase.current === 'recording' || phase.current === 'preparing') void finish();
    });
    return () => subscription.remove();
  }, [finish]);

  // Leaving the step or the screen: the take goes.
  useFocusEffect(
    useCallback(
      () => () => {
        silence();
        discard();
      },
      [discard, silence],
    ),
  );

  /** The learner's answer to "why the mic": go on to the system's dialog, or not now. */
  const explained = useCallback((go: boolean) => answer.current?.(go), []);

  return { state, elapsedMs, uri, start, stop, finish, play, explaining, explained };
}
