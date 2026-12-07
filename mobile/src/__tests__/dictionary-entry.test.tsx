/** Ways into Chi tiết từ besides the search (web lesson-topics-view WordList), M7.7c Pha C. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { WordList } from '../ui/unit-blocks';

jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));
jest.mock('expo-audio', () => ({ useAudioPlayer: () => ({}), useAudioPlayerStatus: () => ({}), setAudioModeAsync: jest.fn() }));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));
const { router } = jest.requireMock<{ router: { navigate: jest.Mock } }>('expo-router');

const word = { id: 12, topicId: 1, hanzi: '学习', pinyin: 'xuéxí', pinyinTone: null, meanings: [{ vi: 'học tập' }], image: null, audio: null };

describe("a word of a lesson's word list", () => {
  it('opens its dictionary page', async () => {
    await render(<WordList words={[word]} />);
    await act(async () => void fireEvent.press(screen.getByRole('link', { name: '学习 xuéxí: học tập' })));
    expect(router.navigate).toHaveBeenCalledWith({ pathname: '/dictionary/[id]', params: { id: '12' } });
  });
});
