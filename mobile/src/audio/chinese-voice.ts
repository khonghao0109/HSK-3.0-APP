/**
 * Nghe (web speech.ts, PO 20/11): the phone's Chinese voice, read only when the learner presses.
 * Docs: https://docs.expo.dev/versions/v58.0.0/sdk/speech/
 */
import type { SpeechOptions, Voice } from 'expo-speech';
import { Platform } from 'react-native';

export const SPEECH_RATE = 0.9;
export const SPEECH_RATE_SLOW = 0.6;

type VoiceLike = Pick<Voice, 'language' | 'identifier'>;

const CHINESE = /^zh(?:[-_]|$)/i;
const MAINLAND = /^zh(?:[-_](?:cn|hans(?:[-_]cn)?))?$/i;

/** zh-CN (or zh, zh-Hans) before other zh voices, one on the phone before a network one (Google names those "-network"). */
export function pickChineseVoice<T extends VoiceLike>(voices: readonly T[]): T | null {
  const rank = (item: T) => (MAINLAND.test(item.language) ? 0 : 2) + (item.identifier.endsWith('-network') ? 1 : 0);
  let best: T | null = null;
  for (const item of voices) {
    if (!CHINESE.test(item.language)) continue;
    if (best === null || rank(item) < rank(best)) best = item;
  }
  return best;
}

/**
 * iOS reads with its default voice for the language (naming one could pick a novelty voice).
 * Android needs the voice: expo-speech turns "zh-CN" there into the phone's own language.
 */
export function speechOptions(voice: VoiceLike, rate: number): SpeechOptions {
  return Platform.OS === 'android' ? { rate, language: 'zh', voice: voice.identifier } : { rate, language: voice.language };
}
