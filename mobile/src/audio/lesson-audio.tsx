/**
 * Lesson audio (M7.7b Pha 2a): one expo-audio player per screen, so only one sound plays at a time.
 * Pha 2d: the phone's Chinese voice and the learner's take go through here too, under the same rule.
 * A.11: each play asks GET /media/:id/access for a short-lived signed URL (relative to the API origin);
 * the content URL itself needs no auth, so the native player streams it directly. Nothing is preloaded.
 * Docs: https://docs.expo.dev/versions/v58.0.0/sdk/audio/
 */
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, type AudioStatus } from 'expo-audio';
import { useFocusEffect } from 'expo-router';
import * as Speech from 'expo-speech';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, Text, View } from 'react-native';

import { requestJson } from '../api/client';
import { parseMediaGrant } from '../api/lesson-content-contract';
import { useSession } from '../auth/session-context';
import { getApiBaseUrl } from '../config';
import { makeStyles, useTheme } from '../theme/theme';
import { font, fontSize, MIN_TOUCH, radius, space } from '../theme/tokens';
import { Icon } from '../ui/icon';
import { useAnnounce } from '../ui/use-announce';
import { pickChineseVoice, SPEECH_RATE, speechOptions } from './chinese-voice';
import { PLAYBACK_MODE } from './recordings';

export const AUDIO_ERROR = 'Không phát được âm thanh.';

type Phase = 'loading' | 'playing' | 'error';
type Current = { mediaId: number; phase: Phase; retried: boolean };
/**
 * What was asked for; whether it plays is read from the player status. `before` is the status the
 * player had when this source was set: until it sends a new one, the status is the previous sound's.
 */
type Request = { mediaId: number; phase: 'loading' | 'error'; retried: boolean; before?: AudioStatus };
export type PlaybackRate = 0.75 | 1;
/** `none`: the phone has no Chinese voice (or its voices cannot be read). */
export type VoiceState = 'loading' | 'ready' | 'none';
type LessonAudio = {
  voice: VoiceState;
  /** The last sentence asked of the phone's voice could not be read. */
  speechFailed: boolean;
  /** Reads Chinese with the phone's voice; silent without one. */
  speak: (text: string, rate?: number) => void;
  /** Plays a file on the phone (the learner's take). */
  playFile: (uri: string) => void;
  /** While the mic is open: `finish` runs before any sound starts. Returns the release. */
  holdMic: (finish: () => Promise<void>) => () => void;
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
  // iOS: kept active, or expo-audio closes the session just after a pause, under the voice. Not on
  // Android, where the same flag holds the audio focus and other apps' audio never resumes.
  const player = useAudioPlayer(null, Platform.OS === 'ios' ? KEEP_SESSION : undefined);
  const status = useAudioPlayerStatus(player);
  const [request, setCurrent] = useState<Request | null>(null);
  // Bumped on every play/stop so a slow grant or an older press never starts.
  const token = useRef(0);
  const mic = useRef<(() => Promise<void>) | null>(null);
  const [voice, setVoice] = useState<{ state: VoiceState; picked: Speech.Voice | null }>({ state: 'loading', picked: null });
  const [speechFailed, setSpeechFailed] = useState(false);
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
    void setAudioModeAsync(PLAYBACK_MODE).catch(() => undefined);
  }, []);

  useEffect(() => {
    let live = true;
    const found = (picked: Speech.Voice | null) => {
      if (live) setVoice({ state: picked ? 'ready' : 'none', picked });
    };
    void Speech.getAvailableVoicesAsync()
      .then(pickChineseVoice)
      .then(found, () => found(null));
    return () => {
      live = false;
    };
  }, []);

  const load = useCallback(
    async (mediaId: number, retried: boolean) => {
      const mine = (token.current += 1);
      // The other sound stops at the press, not when the new grant arrives.
      setSpeechFailed(false);
      hush();
      player.pause();
      setCurrent({ mediaId, phase: 'loading', retried });
      try {
        await mic.current?.();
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
    // The voice first: the player may already be released when the screen closes.
    hush();
    player.pause();
    setCurrent(null);
    setSpeechFailed(false);
  }, [player]);

  /** Everything else stops, then `start` runs unless a later press has taken its place. */
  const takeOver = useCallback(
    async (start: () => void) => {
      const mine = (token.current += 1);
      player.pause();
      setCurrent(null);
      setSpeechFailed(false);
      await mic.current?.();
      await Speech.stop().catch(() => undefined);
      if (mine === token.current) start();
    },
    [player],
  );

  const speak = useCallback(
    (text: string, rate: number = SPEECH_RATE) => {
      const picked = voice.picked;
      if (!picked) return;
      void takeOver(() => {
        const mine = token.current;
        Speech.speak(text, {
          ...speechOptions(picked, rate),
          onError: () => {
            if (mine === token.current) setSpeechFailed(true);
          },
        });
      });
    },
    [takeOver, voice.picked],
  );

  const playFile = useCallback(
    (uri: string) =>
      void takeOver(() => {
        player.replace({ uri });
        player.play();
      }),
    [player, takeOver],
  );

  const holdMic = useCallback((finish: () => Promise<void>) => {
    mic.current = finish;
    return () => {
      if (mic.current === finish) mic.current = null;
    };
  }, []);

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

  const value = { current, clip, toggle, stop, replay, rate, setRate, voice: voice.state, speechFailed, speak, playFile, holdMic };
  return <AudioContext.Provider value={value}>{children}</AudioContext.Provider>;
}

const KEEP_SESSION = { keepAudioSessionActive: true };
const hush = () => void Speech.stop().catch(() => undefined);

export function useLessonAudio(): LessonAudio {
  const audio = useContext(AudioContext);
  if (!audio) throw new Error('useLessonAudio must be used inside LessonAudioProvider.');
  return audio;
}

/** "Giọng mẫu": a real recording first, then the phone's voice; null when there is neither. */
export function modelSound(audio: LessonAudio, text: string, mediaId: number | null): (() => void) | null {
  if (mediaId !== null) return () => audio.replay(mediaId);
  return audio.voice === 'ready' ? () => audio.speak(text, SPEECH_RATE) : null;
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
  const styles = useStyles();
  const { color } = useTheme();
  const { current, toggle, replay } = useLessonAudio();
  const mine = !restart && current?.mediaId === mediaId ? current.phase : null;
  useAnnounce(mine === 'error' ? AUDIO_ERROR : null);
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
        <Text accessibilityRole="alert" style={styles.error}>
          {AUDIO_ERROR}
        </Text>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(({ color, semantic }) => ({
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
}));
