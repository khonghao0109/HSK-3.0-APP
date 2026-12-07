/**
 * The one mp3 of a Listening section (Q387, web exam-section-audio.tsx), M7.7c Pha E. It plays once,
 * straight through, at the position the server clock gives: `serverNow − startedAt`. Nothing here can
 * pause, seek, replay or change the speed. The signed URL comes from the attempt's media-grants route
 * and stays in memory; the length comes from the player, never from the snapshot's `durationMs`.
 * Docs: https://docs.expo.dev/versions/v58.0.0/sdk/audio/
 */
import { setAudioModeAsync, useAudioPlayer, type AudioStatus } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import type { ExamGrants } from '../api/exam-contract';
import { PLAYBACK_MODE } from '../audio/recordings';
import type { AuthSession } from '../auth/session';
import { getApiBaseUrl } from '../config';
import { readGrants } from './exam-api';
import { createListeningClock, listeningPoint, needsReseek, type ListeningClock, type ListeningPoint } from './exam-clock';

/** Failures in a row, none of which got to play, before the learner is asked to retry (web: 3). */
const MAX_RECONNECTS = 3;
const TICK_MS = 1_000;
/**
 * Ticks without sound, in the foreground, before the source is treated as failed. A signed URL lives
 * 300 s at most; this covers a player that keeps buffering on the refused request instead of
 * reporting an error.
 */
const STALL_TICKS = 15;

export type SectionAudioPhase = 'idle' | 'loading' | 'playing' | 'ended' | 'error';
export type SectionAudio = {
  /** `idle`: no Listening file, or the room is locked. */
  phase: SectionAudioPhase;
  /** Whole seconds, rounded up; null until the player knows the length of the file. */
  remainingSeconds: number | null;
  /** 0 to 1; null until the player knows the length of the file. */
  positionRatio: number | null;
  /** Starts over with a fresh grant; the only action there is. */
  retry: () => void;
};
export type SectionAudioInput = {
  session: Pick<AuthSession, 'request'>;
  attemptId: number;
  /** `sections[].audio.mediaId` of the Listening section, null when there is none. */
  mediaId: number | null;
  startedAt: string;
  serverNow: string;
  /** Submitted, expired or closed: no grant is asked for and the player is silent. */
  locked: boolean;
  /** Reads the attempt again and answers its `serverNow`; null when it could not be read. */
  refreshServerNow: () => Promise<string | null>;
};

type Point = ListeningPoint & { duration: number };

export function useSectionAudio({ session, attemptId, mediaId, startedAt, serverNow, locked, refreshServerNow }: SectionAudioInput): SectionAudio {
  const player = useAudioPlayer(null);
  const [phase, setPhase] = useState<Exclude<SectionAudioPhase, 'idle'>>('loading');
  const [point, setPoint] = useState<Point | null>(null);
  const clock = useRef<ListeningClock | null>(null);
  const refresh = useRef(refreshServerNow);
  const restart = useRef<(() => void) | null>(null);
  useEffect(() => {
    refresh.current = refreshServerNow;
  });

  /** A later server time moves the position forward; it never goes back (no audio is heard twice). */
  const advance = useCallback(
    (now: string | null) => {
      if (now === null) return;
      const next = createListeningClock({ startedAt, serverNow: now });
      if (!clock.current || next.elapsed() > clock.current.elapsed()) clock.current = next;
    },
    [startedAt],
  );
  useEffect(() => advance(serverNow), [advance, serverNow]);

  useEffect(() => {
    // Heard with the iOS ringer switch off; never in the background (PO 07/12).
    void setAudioModeAsync(PLAYBACK_MODE).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (mediaId === null || locked) return;
    let alive = true;
    let now: Exclude<SectionAudioPhase, 'idle'> = 'loading';
    let failures = 0;
    /** Between a failure and the next source: the old source's events mean nothing. */
    let connecting = true;
    let attempt = 0;
    let duration = 0;
    /** The current source has been seeked and told to play. */
    let started = false;
    let seeking = false;
    let playing = false;
    let stalled = 0;
    let away = false;
    /** The app went to the background, where this hook stops the sound itself. */
    let paused = false;
    /** Where the player last said it was. */
    let heard = 0;
    let flight: Promise<ExamGrants> | null = null;

    const to = (next: typeof now) => {
      now = next;
      setPhase(next);
    };
    const silence = () => {
      try {
        player.pause();
        player.replace(null);
      } catch {
        // Already released together with the screen.
        return;
      }
    };
    /** Where the server clock is in the file; past its end the section is over, playing or not. */
    const measure = (show = true): ListeningPoint | null => {
      const at = clock.current ? listeningPoint(clock.current.elapsed(), duration) : null;
      if (at === null) return null;
      if (show || at.ended) setPoint({ ...at, duration });
      if (at.ended && now !== 'ended') {
        to('ended');
        player.pause();
      }
      return at;
    };
    const seekPlay = (position: number) => {
      seeking = true;
      // Play only after the seek: the start of the file must not be heard first.
      void player
        .seekTo(position)
        .catch(() => undefined)
        .then(() => {
          seeking = false;
          if (alive && !connecting && now !== 'ended' && now !== 'error') player.play();
        });
    };
    const connect = async () => {
      const mine = (attempt += 1);
      now = 'loading';
      connecting = true;
      started = false;
      playing = false;
      stalled = 0;
      advance(await refresh.current().catch(() => null));
      if (!alive || mine !== attempt) return;
      setPhase('loading');
      // Single flight; a new grant on every connection, the last one may have expired.
      flight ??= readGrants(session, attemptId).finally(() => {
        flight = null;
      });
      const url = await flight.then(
        (reply) => reply.grants.find((grant) => grant.mediaId === mediaId)?.url ?? null,
        () => null,
      );
      if (!alive || mine !== attempt) return;
      if (url === null) {
        to('error');
        return;
      }
      connecting = false;
      player.replace({ uri: new URL(getApiBaseUrl()).origin + url });
    };
    const fail = () => {
      failures += 1;
      if (failures <= MAX_RECONNECTS) void connect();
      else {
        silence();
        to('error');
      }
    };
    const retry = () => {
      failures = 0;
      void connect();
    };

    const status = player.addListener('playbackStatusUpdate', (update: AudioStatus) => {
      if (connecting || now === 'ended' || now === 'error') return;
      if (update.error) return fail();
      playing = update.playing;
      heard = update.currentTime;
      if (!update.isLoaded || !(update.duration > 0)) return;
      duration = update.duration;
      if (update.didJustFinish) {
        setPoint({ ended: true, position: duration, remaining: 0, duration });
        return to('ended');
      }
      // The tick draws the position; a status only draws it when the length first becomes known.
      const at = measure(!started);
      if (!at || at.ended) return;
      if (!started) {
        started = true;
        return seekPlay(at.position);
      }
      if (!update.playing) return;
      failures = 0;
      stalled = 0;
      if (now !== 'playing') to('playing');
      if (!seeking && needsReseek(update.currentTime, at.position)) {
        seeking = true;
        void player
          .seekTo(at.position)
          .catch(() => undefined)
          .then(() => {
            seeking = false;
          });
      }
    });

    const tick = setInterval(() => {
      if (now === 'ended' || now === 'error') return;
      if (measure()?.ended || connecting || away) return;
      if (playing) {
        stalled = 0;
        return;
      }
      stalled += 1;
      if (stalled >= STALL_TICKS) fail();
      // No pause exists here: one that happened came from the system.
      else if (started && !seeking) player.play();
    }, TICK_MS);

    const app = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        away = true;
        if (state === 'background') {
          paused = true;
          player.pause();
        }
        return;
      }
      away = false;
      const wasPaused = paused;
      paused = false;
      stalled = 0;
      if (now === 'error') return retry();
      void refresh
        .current()
        .catch(() => null)
        .then((fresh) => {
          advance(fresh);
          if (!alive || connecting || !started || now === 'ended' || now === 'error') return;
          const at = measure();
          // iOS `inactive` (Control Center, the notification shade) leaves the sound running: a seek
          // there would be heard, so it is made only when the player is off the clock.
          if (at && !at.ended && (wasPaused || needsReseek(heard, at.position))) seekPlay(at.position);
        });
    });

    restart.current = retry;
    void connect();
    return () => {
      alive = false;
      restart.current = null;
      status.remove();
      clearInterval(tick);
      app.remove();
      silence();
      setPhase('loading');
      setPoint(null);
    };
  }, [advance, attemptId, locked, mediaId, player, session]);

  const retry = useCallback(() => restart.current?.(), []);
  const active = mediaId !== null && !locked;
  return {
    phase: active ? phase : 'idle',
    remainingSeconds: active && point ? Math.ceil(point.remaining) : null,
    positionRatio: active && point ? point.position / point.duration : null,
    retry,
  };
}
