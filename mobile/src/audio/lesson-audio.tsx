/**
 * Lesson audio (M7.7b Pha 2a): one expo-audio player per screen, so only one sound plays at a time.
 * A.11: each play asks GET /media/:id/access for a short-lived signed URL (relative to the API origin);
 * the content URL itself needs no auth, so the native player streams it directly. Nothing is preloaded.
 * Docs: https://docs.expo.dev/versions/v58.0.0/sdk/audio/
 */
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, type AudioStatus } from 'expo-audio';
import { useFocusEffect } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from 'react-native';

import { requestJson } from '../api/client';
import { parseMediaGrant } from '../api/lesson-content-contract';
import { useSession } from '../auth/session-context';
import { getApiBaseUrl } from '../config';
import { color, font, fontSize, MIN_TOUCH, radius, semantic, space } from '../theme/tokens';
import { Icon } from '../ui/icon';

export const AUDIO_ERROR = 'Không phát được âm thanh.';

type Phase = 'loading' | 'playing' | 'error';
type Current = { mediaId: number; phase: Phase; retried: boolean };
/**
 * What was asked for; whether it plays is read from the player status. `before` is the status the
 * player had when this source was set: until it sends a new one, the status is the previous sound's.
 */
type Request = { mediaId: number; phase: 'loading' | 'error'; retried: boolean; before?: AudioStatus };
export type PlaybackRate = 0.75 | 1;
type LessonAudio = {
  current: Current | null;
  /** Where the playing sound is, and its length as read from the file (seconds); null when none plays. */
  clip: { time: number; duration: number } | null;
  toggle: (mediaId: number) => void;
  stop: () => void;
  /** Starts the sound from the beginning, playing or not. */
  replay: (mediaId: number) => void;
  /** One speed for every sound of this screen, applied at once (Q171). */
  rate: PlaybackRate;
  setRate: (rate: PlaybackRate) => void;
};

const AudioContext = createContext<LessonAudio | null>(null);

export function LessonAudioProvider({ children }: { children: ReactNode }) {
  const session = useSession();
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const [request, setCurrent] = useState<Request | null>(null);
  // Bumped on every play/stop so a slow grant for an older press never starts.
  const token = useRef(0);
  const currentRef = useRef(request);
  const statusRef = useRef(status);
  useEffect(() => {
    currentRef.current = request;
    statusRef.current = status;
  });
  let current: Current | null = request;
  if (request?.phase === 'loading' && request.before && status !== request.before) {
    if (status.playing) current = { ...request, phase: 'playing' };
    else if (status.didJustFinish) current = null;
  }

  useEffect(() => {
    // Lesson audio should be heard with the iOS ringer switch off; it never plays in the background.
    void setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: false }).catch(() => undefined);
  }, []);

  const load = useCallback(
    async (mediaId: number, retried: boolean) => {
      const mine = (token.current += 1);
      // The other sound stops at the press, not when the new grant arrives.
      player.pause();
      setCurrent({ mediaId, phase: 'loading', retried });
      try {
        const grant = await requestJson(session, `/media/${mediaId}/access`, parseMediaGrant);
        if (mine !== token.current) return;
        const before = statusRef.current;
        player.replace({ uri: new URL(getApiBaseUrl()).origin + grant.url });
        player.play();
        setCurrent({ mediaId, phase: 'loading', retried, before });
      } catch {
        if (mine === token.current) setCurrent({ mediaId, phase: 'error', retried });
      }
    },
    [player, session],
  );

  const stop = useCallback(() => {
    token.current += 1;
    player.pause();
    setCurrent(null);
  }, [player]);

  // A signed URL lives 300 s; a failed playback (an expired grant) gets one fresh grant.
  useEffect(() => {
    const now = currentRef.current;
    if (!status.error || !now?.before || status === now.before || now.phase === 'error') return;
    if (!now.retried) void load(now.mediaId, true);
    else {
      player.pause();
      setCurrent({ ...now, phase: 'error' });
    }
  }, [status, load, player]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') stop();
    });
    return () => subscription.remove();
  }, [stop]);
  useFocusEffect(useCallback(() => stop, [stop]));

  const toggle = useCallback(
    (mediaId: number) => {
      if (current?.mediaId === mediaId && current.phase !== 'error') stop();
      else void load(mediaId, false);
    },
    [current, load, stop],
  );

  const replay = useCallback((mediaId: number) => void load(mediaId, false), [load]);
  const [rate, setRateState] = useState<PlaybackRate>(1);
  const setRate = useCallback(
    (next: PlaybackRate) => {
      player.setPlaybackRate(next);
      setRateState(next);
    },
    [player],
  );
  const clip = current?.phase === 'playing' && status.duration > 0 ? { time: status.currentTime, duration: status.duration } : null;

  return <AudioContext.Provider value={{ current, clip, toggle, stop, replay, rate, setRate }}>{children}</AudioContext.Provider>;
}

export function useLessonAudio(): LessonAudio {
  const audio = useContext(AudioContext);
  if (!audio) throw new Error('useLessonAudio must be used inside LessonAudioProvider.');
  return audio;
}

type AudioButtonProps = {
  mediaId: number;
  label: string;
  text?: string;
  variant?: 'circle' | 'pill';
  /** "Nghe lại": always from the start; the sound's state and error show on its main button. */
  restart?: boolean;
};

/** lesson-units `.lu-say` (pill, with text) or vu-card `.uxa-say` (44 px circle). */
export function AudioButton({ mediaId, label, text, variant = text ? 'pill' : 'circle', restart = false }: AudioButtonProps) {
  const { current, toggle, replay } = useLessonAudio();
  const mine = !restart && current?.mediaId === mediaId ? current.phase : null;
  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ busy: mine === 'loading', selected: mine === 'playing' }}
        onPress={() => (restart ? replay(mediaId) : toggle(mediaId))}
        style={({ pressed }) => [variant === 'pill' ? styles.pill : styles.circle, pressed && styles.pressed]}
      >
        {mine === 'loading' ? <ActivityIndicator size="small" color={color.navy900} /> : <Icon name="volume" size={20} color={color.navy900} />}
        {text ? <Text style={styles.text}>{text}</Text> : null}
      </Pressable>
      {mine === 'error' ? (
        <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={styles.error}>
          {AUDIO_ERROR}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'flex-start', gap: space[1] },
  circle: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: space[4],
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceCard,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
  },
  pressed: { backgroundColor: color.navy100 },
  text: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textStrong },
  error: { fontFamily: font.sansMedium, fontSize: fontSize.sm, color: color.alertErrorText },
});
