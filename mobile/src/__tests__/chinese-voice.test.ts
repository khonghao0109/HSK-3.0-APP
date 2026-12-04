/** The device voice that reads Chinese (web speech.ts pickChineseVoice, on expo-speech voices). */
import { Platform } from 'react-native';

import { pickChineseVoice, SPEECH_RATE, SPEECH_RATE_SLOW, speechOptions } from '../audio/chinese-voice';

const voice = (language: string, identifier = language) => ({ identifier, name: identifier, language, quality: 'Default' });

afterEach(() => jest.restoreAllMocks());

describe('pickChineseVoice', () => {
  it('reads at the web speeds', () => {
    expect([SPEECH_RATE, SPEECH_RATE_SLOW]).toEqual([0.9, 0.6]);
  });
  it('takes a mainland voice before another Chinese one', () => {
    expect(pickChineseVoice([voice('en-US'), voice('zh-HK'), voice('zh-CN')])?.language).toBe('zh-CN');
    expect(pickChineseVoice([voice('zh-TW'), voice('zh-Hans-CN')])?.language).toBe('zh-Hans-CN');
  });
  it('takes a voice on the phone before a network one', () => {
    const picked = pickChineseVoice([voice('zh-CN', 'cmn-cn-x-ccc-network'), voice('zh-CN', 'cmn-cn-x-ccc-local')]);
    expect(picked?.identifier).toBe('cmn-cn-x-ccc-local');
  });
  it('settles for any Chinese voice, and finds none among other languages', () => {
    expect(pickChineseVoice([voice('en-US'), voice('zh-TW')])?.language).toBe('zh-TW');
    expect(pickChineseVoice([voice('en-US'), voice('vi-VN'), voice('zhx')])).toBeNull();
    expect(pickChineseVoice([])).toBeNull();
  });
});

describe('speechOptions', () => {
  const picked = voice('zh-CN', 'cmn-cn-x-ccc-local');
  it('asks iOS for the language, so the phone reads with its own default voice for it', () => {
    expect(speechOptions(picked, 0.6)).toEqual({ rate: 0.6, language: 'zh-CN' });
  });
  it('names the voice on Android, which cannot parse a language tag with a region', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    expect(speechOptions(picked, 0.9)).toEqual({ rate: 0.9, language: 'zh', voice: 'cmn-cn-x-ccc-local' });
  });
});
