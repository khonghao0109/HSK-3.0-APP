/**
 * The clip of one question or of its group in the exam room (Q123, web exam-take.tsx), M7.7c Pha F.
 * One listen per question: the speed is chosen before the press, there is no pause, seek or replay,
 * and the mark "heard" lives in this hook only, so entering the room again allows a new listen
 * (accepted by Q123). The signed URL comes from the attempt's media-grants and stays in memory.
 * Docs: https://docs.expo.dev/versions/v58.0.0/sdk/audio/
 */
import { useAudioPlayer, type AudioStatus } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

export type ClipSpeed = '0.75' | '1';
/** `uri` is absolute; `expiresAt` in epoch milliseconds. */
export type ExamGrant = { uri: string; expiresAt: number };
/** One media-grants reply: it replaces the one before as a whole. */
export type ExamGrantSet = { byMedia: ReadonlyMap<number, ExamGrant>; unavailable: ReadonlySet<number> };

export type QuestionAudioInput = {
  /** Key of the question on screen. */
  questionKey: string | undefined;
  /** `questionAudio(entry)?.mediaId`; null: the question has no clip. */
  mediaId: number | null;
  /** The attempt takes no more answers: nothing can be started. */
  locked: boolean;
  /** The question is not in front of the learner: the review before submitting is open, or another screen covers the room. */
  hidden: boolean;
  /** The last grants read; null before the first one. */
  grants: ExamGrantSet | null;
  /** The last grants read failed and nothing usable is left in memory. */
  grantsFailed: boolean;
  /** A fresh read, shared with every other caller; null when it failed or the room is locked. */
  loadGrants: () => Promise<ExamGrantSet | null>;
};

export type QuestionAudio = {
  /** `heard`: this question has had its one listen. */
  state: 'ready' | 'playing' | 'heard';
  /** The grant is being read after the press: nothing plays yet and no listen is open. */
  loading: boolean;
  /** No grant can be had for the clip: the message stands in place of the player. */
  unavailable: boolean;
  /** The clip did not load or play; shown under the player. */
  failed: boolean;
  /** One choice for the whole room. */
  speed: ClipSpeed;
  setSpeed: (speed: ClipSpeed) => void;
  /** Seconds, 0 until the player knows them. */
  position: number;
  duration: number;
  play: () => void;
};

const NO_PROGRESS = { position: 0, duration: 0 };
/** A grant this close to its end is read anew before it is used (web GRANT_REFRESH_WINDOW_MS). */
const GRANT_REFRESH_WINDOW_MS = 15_000;
/**
 * A turn in which the player neither plays nor moves on for this long is given up as a failed load:
 * a refused or stalled source can go on buffering without ever reporting an error (as `STALL_TICKS`
 * of the section file). The grant read before it is bounded by the request timeout, 15 s as well.
 */
const STALL_MS = 15_000;
/** Near the end of an exam a grant lives `remaining + 60` s, not 300: its own `expiresAt` decides. */
// Freshness only saves a read: a wrong device clock costs at most one failed load, never a deadline.
export const isFreshGrant = (grant: ExamGrant | undefined): grant is ExamGrant => grant !== undefined && grant.expiresAt - Date.now() >= GRANT_REFRESH_WINDOW_MS;

/** null: the question on screen has no clip. */
export function useQuestionAudio({ questionKey, mediaId, locked, hidden, grants, grantsFailed, loadGrants }: QuestionAudioInput): QuestionAudio | null {
  const player = useAudioPlayer(null);
  /** Key of the question whose listening turn is open. */
  const [turn, setTurn] = useState<string | null>(null);
  const [heard, setHeard] = useState<ReadonlySet<string>>(new Set());
  const [speed, setSpeed] = useState<ClipSpeed>('1');
  const [progress, setProgress] = useState(NO_PROGRESS);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const turnRef = useRef<string | null>(null);
  /** The grant read of a press that has not started its clip yet; a stop drops it. */
  const pending = useRef<object | null>(null);
  const watch = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Starts the stall watch over; set by the effect that knows what a fault is. */
  const rearm = useRef<() => void>(() => undefined);
  /** Where the player last said it was, within the open turn. */
  const reached = useRef(0);
  /** The player holds a source. */
  const sourced = useRef(false);
  /** Media that already had their one automatic fresh grant after an error. */
  const retried = useRef(new Set<number>());
  const alive = useRef(true);
  // What is on screen now, for the replies that come back later.
  const shown = useRef({ questionKey, mediaId, locked, hidden, speed, heard, grants, loadGrants });
  useEffect(() => {
    shown.current = { questionKey, mediaId, locked, hidden, speed, heard, grants, loadGrants };
  });
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const endTurn = useCallback((asHeard: boolean) => {
    const key = turnRef.current;
    turnRef.current = null;
    setTurn(null);
    if (watch.current !== null) clearTimeout(watch.current);
    watch.current = null;
    if (key !== null && asHeard) setHeard((old) => new Set(old).add(key));
  }, []);

  const silence = useCallback(() => {
    if (!sourced.current) return;
    sourced.current = false;
    try {
      player.pause();
      player.replace(null);
    } catch {
      // Already released together with the screen.
      return;
    }
  }, [player]);

  /**
   * The one way a clip is silenced (web `stopListeningTurn`): a turn that was open counts as the
   * listen of its question, whatever cut it short. A press still waiting for its grant opened none.
   */
  const stop = useCallback(() => {
    pending.current = null;
    setLoading(false);
    endTurn(true);
    setProgress(NO_PROGRESS);
    setFailed(false);
    silence();
  }, [endTurn, silence]);

  // Another question, the review before submitting, a lock, a screen over the room, the room left.
  useEffect(() => (locked || hidden ? undefined : stop), [questionKey, locked, hidden, stop]);
  // iOS `inactive` (Control Center) stops nothing, as for the section file.
  useEffect(() => {
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'background') stop();
    });
    return () => app.remove();
  }, [stop]);

  /** Opens the turn of `key` and starts the clip; the source is not touched again until the turn is over. */
  const begin = useCallback(
    (key: string, grant: ExamGrant) => {
      turnRef.current = key;
      setTurn(key);
      setFailed(false);
      sourced.current = true;
      player.replace({ uri: grant.uri });
      // After the new source: a rate belongs to what is loaded.
      player.setPlaybackRate(shown.current.speed === '0.75' ? 0.75 : 1);
      player.play();
      reached.current = 0;
      rearm.current();
    },
    [player],
  );

  const play = useCallback(async () => {
    const { questionKey: key, mediaId: id, locked: over, hidden: away } = shown.current;
    if (over || away || key === undefined || id === null || pending.current !== null || turnRef.current !== null || shown.current.heard.has(key)) return;
    let grant = shown.current.grants?.byMedia.get(id);
    // A media that has failed once is not trusted on its kept grant, whatever the device clock says of it.
    if (!isFreshGrant(grant) || retried.current.has(id)) {
      const mine = {};
      pending.current = mine;
      setLoading(true);
      // A read that fails leaves the grant in memory to try: it may still be good for a few seconds.
      grant = (await shown.current.loadGrants())?.byMedia.get(id) ?? grant;
      // Stopped while the grant was read: nothing was heard, the listen is still there.
      if (!alive.current || pending.current !== mine) return;
      pending.current = null;
      setLoading(false);
    }
    if (grant) return begin(key, grant);
    setFailed(true);
  }, [begin]);

  useEffect(() => {
    /**
     * An error never uses up the listen (Q123). Each media gets one fresh grant by itself; the clip
     * starts again only if it was being heard and its question is still on screen.
     */
    const fault = () => {
      const { questionKey: key, mediaId: id } = shown.current;
      if (key === undefined || id === null) return;
      const wasListening = turnRef.current === key;
      endTurn(false);
      setFailed(true);
      if (retried.current.has(id) || shown.current.locked) return;
      retried.current.add(id);
      void shown.current.loadGrants().then((fresh) => {
        const grant = fresh?.byMedia.get(id);
        const now = shown.current;
        if (!alive.current || !grant || now.questionKey !== key) return;
        if (!wasListening) return setFailed(false);
        if (turnRef.current === null && !now.locked && !now.hidden) begin(key, grant);
      });
    };
    rearm.current = () => {
      if (watch.current !== null) clearTimeout(watch.current);
      watch.current = setTimeout(() => {
        watch.current = null;
        // Dropped first: a source that loads after all must not sound outside a turn.
        silence();
        fault();
      }, STALL_MS);
    };
    const status = player.addListener('playbackStatusUpdate', (update: AudioStatus) => {
      if (update.error) return fault();
      if (turnRef.current === null) return;
      if (update.playing || update.currentTime > reached.current) rearm.current();
      reached.current = Math.max(reached.current, update.currentTime);
      if (update.isLoaded && update.duration > 0) setProgress({ position: update.currentTime, duration: update.duration });
      if (update.didJustFinish) endTurn(true);
    });
    return () => {
      status.remove();
      if (watch.current !== null) clearTimeout(watch.current);
      watch.current = null;
    };
  }, [player, begin, endTurn, silence]);

  if (questionKey === undefined || mediaId === null) return null;
  return {
    state: turn === questionKey ? 'playing' : heard.has(questionKey) ? 'heard' : 'ready',
    loading,
    unavailable: grants ? grants.unavailable.has(mediaId) || !grants.byMedia.has(mediaId) : grantsFailed,
    failed,
    speed,
    setSpeed,
    ...progress,
    play: () => void play(),
  };
}
