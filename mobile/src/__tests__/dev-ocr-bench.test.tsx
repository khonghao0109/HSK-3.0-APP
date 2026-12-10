/**
 * The OCR measuring screen (M7.5b Pha A, A4): only the development variant has it; the release sends the learner home
 * and loads nothing.
 */
import { act, render, screen } from '@testing-library/react-native';

import { recognizeHanzi } from '../ocr/hanzi-ocr';
import DevOcrBench from '../app/dev-ocr';

const mockParams: { src?: string } = {};
jest.mock('expo-router', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Redirect: ({ href }: { href: string }) => <Text>redirect:{href}</Text>,
    useLocalSearchParams: () => mockParams,
  };
});
const mockExtra = { appVariant: 'release' };
// A getter: the factory runs before `mockExtra` exists.
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return { extra: mockExtra };
    },
  },
}));
jest.mock('../ocr/hanzi-ocr', () => ({ recognizeHanzi: jest.fn() }));
const mockDownloads: string[] = [];
jest.mock('expo-file-system', () => {
  class File {
    uri: string;
    exists = false;
    constructor(_dir: unknown, name: string) {
      this.uri = `file:///cache/${name}`;
    }
    delete = jest.fn();
    static downloadFileAsync = jest.fn(async (url: string) => void mockDownloads.push(url));
  }
  return { File, Paths: { cache: 'cache' } };
});

const fetchMock = jest.fn();
const variant = (value: string) => {
  mockExtra.appVariant = value;
};

beforeEach(() => {
  globalThis.fetch = fetchMock;
  fetchMock.mockReset();
  mockDownloads.length = 0;
  mockParams.src = 'http://127.0.0.1:3352';
});

it('is not in the release: it sends the learner home and loads nothing', async () => {
  variant('release');
  await act(async () => void render(<DevOcrBench />));
  expect(screen.getByText('redirect:/')).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(recognizeHanzi).not.toHaveBeenCalled();
});

it('in the development variant reads every sample in the cache and reports the text and the time of each', async () => {
  variant('development');
  fetchMock
    .mockResolvedValueOnce({
      json: async () => ['a-01.png', 'b-02.png', '../escape.png'],
    })
    .mockResolvedValueOnce({ ok: true });
  jest
    .mocked(recognizeHanzi)
    .mockResolvedValueOnce({ text: '你好', lines: [] })
    .mockRejectedValueOnce(Object.assign(new Error('OCR_FAILED'), { code: 'OCR_FAILED' }));
  await act(async () => void render(<DevOcrBench />));
  expect(mockDownloads).toEqual(['http://127.0.0.1:3352/a-01.png', 'http://127.0.0.1:3352/b-02.png']);
  expect(recognizeHanzi).toHaveBeenCalledWith('file:///cache/ocr-bench-a-01.png');
  const [url, init] = fetchMock.mock.calls[1];
  expect(url).toBe('http://127.0.0.1:3352/results');
  const sent = JSON.parse(init.body);
  expect(sent.results).toEqual([
    { name: 'a-01.png', ms: expect.any(Number), text: '你好' },
    { name: 'b-02.png', ms: expect.any(Number), error: 'OCR_FAILED' },
  ]);
  expect(screen.getByText('Xong 2 ảnh')).toBeTruthy();
});

it('reads samples from the loopback only', async () => {
  variant('development');
  mockParams.src = 'https://example.com';
  await act(async () => void render(<DevOcrBench />));
  expect(fetchMock).not.toHaveBeenCalled();
  expect(screen.getByText('Thiếu nguồn ảnh mẫu')).toBeTruthy();
});
