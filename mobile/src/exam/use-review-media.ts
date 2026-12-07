/**
 * Pictures and clips of the post-submit review (web exam-review-media.tsx; api.md A.9d media-grants,
 * 300 s for a finished attempt), M7.7c Pha F. One read of the grants for the whole screen; a media
 * that fails gets one fresh read, and a failure of that fresh address is final: once it played or
 * loaded, the next failure is an expiry again and gets its own read. The signed addresses stay in this
 * state: never stored, never logged. Clips replay without a limit, one at a time, and stop when the
 * screen is left.
 */
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import type { ExamMedia } from '../api/exam-contract';
import { PLAYBACK_MODE } from '../audio/recordings';
import { useSession } from '../auth/session-context';
import { getApiBaseUrl } from '../config';
import { useRefocus } from '../learn/use-refocus';
import { readGrants } from './exam-api';

type MediaRef = Pick<ExamMedia, 'mediaId' | 'kind'>;
type Uris = ReadonlyMap<string, string>;
/** A grant is for one media of one kind. */
const keyOf = (ref: MediaRef) => `${ref.kind}:${ref.mediaId}`;

export type ReviewMediaState =
  | { phase: 'loading' }
  /** `again`: the address is a fresh one after a failure, so the element loads once more. */
  | { phase: 'ready'; uri: string; again: boolean }
  | { phase: 'unavailable' };
export type ReviewClipState = 'idle' | 'loading' | 'playing';

export function useReviewMedia(attemptId: number, wanted: boolean) {
  const session = useSession();
  const player = useAudioPlayer(null);
  /** null: not read yet. */
  const [uris, setUris] = useState<Uris | 'failed' | null>(null);
  const [retries, setRetries] = useState<ReadonlyMap<string, 'again' | 'dead'>>(() => new Map());
  const [clip, setClip] = useState<{ key: string; phase: Exclude<ReviewClipState, 'idle'> } | null>(null);
  const flight = useRef<Promise<Uris | null> | null>(null);
  const asked = useRef(new Set<string>());
  /** The clip in the player, and a count that moves on every start and stop. */
  const sounding = useRef<MediaRef | null>(null);
  const turn = useRef(0);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const load = useCallback(() => {
    flight.current ??= readGrants(session, attemptId)
      .then(
        (reply): Uris | null => {
          const origin = new URL(getApiBaseUrl()).origin;
          const next = new Map(reply.grants.map((grant) => [keyOf(grant), origin + grant.url]));
          if (live.current) setUris(next);
          return next;
        },
        () => {
          // A failed refresh leaves the addresses that still work.
          if (live.current) setUris((before) => before ?? 'failed');
          return null;
        },
      )
      .finally(() => {
        flight.current = null;
      });
    return flight.current;
  }, [session, attemptId]);
  useEffect(() => {
    if (wanted) void load();
  }, [wanted, load]);
  // The web reads grants that could not be read on its next mount; here, when the learner is back.
  const lost = uris === 'failed';
  useRefocus(() => {
    if (lost) void load();
  });
  useEffect(() => {
    if (!lost) return undefined;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void load();
    });
    return () => subscription.remove();
  }, [lost, load]);

  /** The fresh address of a media that failed, or null when the one before was fresh too or it gets no grant. */
  const refresh = useCallback(
    async (ref: MediaRef) => {
      const key = keyOf(ref);
      const first = !asked.current.has(key);
      asked.current.add(key);
      const uri = first ? ((await load())?.get(key) ?? null) : null;
      if (live.current) setRetries((before) => new Map(before).set(key, uri === null ? 'dead' : 'again'));
      return uri;
    },
    [load],
  );
  /** The address worked: a later failure is a new expiry. */
  const worked = useCallback((ref: MediaRef) => void asked.current.delete(keyOf(ref)), []);

  const stateOf = (ref: MediaRef): ReviewMediaState => {
    if (uris === null) return { phase: 'loading' };
    const key = keyOf(ref);
    const uri = uris === 'failed' || retries.get(key) === 'dead' ? undefined : uris.get(key);
    return uri === undefined ? { phase: 'unavailable' } : { phase: 'ready', uri, again: retries.get(key) === 'again' };
  };

  const stop = useCallback(() => {
    turn.current += 1;
    sounding.current = null;
    try {
      player.pause();
    } catch {
      // Already released together with the screen.
    }
    setClip(null);
  }, [player]);

  const start = useCallback(
    (ref: MediaRef, uri: string) => {
      turn.current += 1;
      sounding.current = ref;
      player.pause();
      player.replace({ uri });
      player.play();
      setClip({ key: keyOf(ref), phase: 'loading' });
    },
    [player],
  );

  useEffect(() => {
    const subscription = player.addListener('playbackStatusUpdate', (status) => {
      const ref = sounding.current;
      if (!ref) return;
      if (status.error) {
        const mine = turn.current;
        // Until the next source, the events of this one mean nothing.
        sounding.current = null;
        player.pause();
        // Most likely an expired address: once more with a fresh one, unless the learner moved on.
        void refresh(ref).then((uri) => {
          if (!live.current || mine !== turn.current) return;
          if (uri === null) stop();
          else start(ref, uri);
        });
      } else if (status.didJustFinish) {
        // Only a turn that ended without an error proves the address: one that starts and breaks is not retried for ever.
        worked(ref);
        stop();
      } else if (status.playing) {
        const key = keyOf(ref);
        // The same object while it plays: a status tick redraws nothing.
        setClip((old) => (old?.key === key && old.phase === 'playing' ? old : { key, phase: 'playing' }));
      }
    });
    return () => subscription.remove();
  }, [player, refresh, start, stop, worked]);

  useEffect(() => {
    // Heard with the iOS ringer switch off; never in the background.
    void setAudioModeAsync(PLAYBACK_MODE).catch(() => undefined);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') stop();
    });
    return () => subscription.remove();
  }, [stop]);
  useFocusEffect(useCallback(() => stop, [stop]));

  const clipOf = (ref: MediaRef): ReviewClipState => (clip?.key === keyOf(ref) ? clip.phase : 'idle');
  /** Plays the clip from its start, or stops it when it is the one sounding. */
  const toggle = (ref: MediaRef) => {
    const state = stateOf(ref);
    if (clip?.key === keyOf(ref)) {
      if (clip.phase === 'playing') worked(ref);
      stop();
    }
    else if (state.phase === 'ready') start(ref, state.uri);
  };

  return { stateOf, clipOf, toggle, failed: refresh, loaded: worked };
}

export type ReviewMedia = ReturnType<typeof useReviewMedia>;
