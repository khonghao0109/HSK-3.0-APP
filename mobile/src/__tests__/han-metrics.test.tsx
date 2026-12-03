/** Android pads Noto Serif SC to about 2.86em unless includeFontPadding is off (measured in K0). */
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { SessionProvider } from '../auth/session-context';
import { font } from '../theme/tokens';
import { Matching } from '../ui/exercise-bodies';
import { WordList } from '../ui/unit-blocks';
import { StudyCard } from '../ui/vocabulary-steps';

jest.mock('expo-audio', () => ({ useAudioPlayer: () => ({}), useAudioPlayerStatus: () => ({}), setAudioModeAsync: jest.fn() }));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));

const flat = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style);

const word = { id: 1, topicId: 1, hanzi: '周末', pinyin: 'zhōumò', pinyinTone: null, meanings: [{ vi: 'cuối tuần' }], image: null, audio: null };

describe('Han text sizes like iOS on Android (K0: taller cards)', () => {
  it('in the old grammar word list', async () => {
    await render(<WordList words={[word]} />);
    expect(flat('周末')).toMatchObject({ fontFamily: font.cnSerif, includeFontPadding: false });
  });

  it('in the matching cells', async () => {
    await render(<Matching pairs={[{ id: 'a', left: '家', right: 'nhà' }]} rightOrder={['a']} moves={[]} locked={false} onMove={() => undefined} />);
    expect(flat('家')).toMatchObject({ fontFamily: font.cnSerif, includeFontPadding: false });
  });
});

// A line box under about 1.25 em cuts the top of tall characters (seen on iOS: 打算 on the word card).
describe('Han text keeps room above tall characters', () => {
  it.each([null, { id: 7, altText: null }])('on the word card (image: %o)', async (image) => {
    const study = { id: 1, hanzi: '打算', pinyin: 'dǎsuàn', meaning: 'dự định', firstMeaning: 'dự định', partOfSpeech: null, image, audio: null, example: null };
    // The image reads its signed URL through the session; this one never answers.
    const session = { request: () => new Promise(() => undefined) } as never;
    await render(
      <SessionProvider session={session}>
        <StudyCard word={study} headingRef={() => undefined} />
      </SessionProvider>,
    );
    const style = flat('打算');
    expect(style.lineHeight / style.fontSize).toBeGreaterThanOrEqual(1.25);
  });
});
