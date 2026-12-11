/**
 * The handwriting measuring screen (M7.5a Pha 5): only the development variant has it; the release sends the learner
 * home and measures nothing. On a device it reads synthetic drawings with the real matcher and shows the times.
 */
import { act, render, screen } from '@testing-library/react-native';

import DevHandwritingBench from '../app/dev-handwriting';

jest.mock('expo-router', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { Redirect: ({ href }: { href: string }) => <Text>redirect:{href}</Text> };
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
const mockRecognize = jest.fn((_strokes: unknown) => ['一']);
jest.mock('../handwriting/recognize', () => ({ handwritingRecognizer: () => ({ recognize: mockRecognize }) }));

beforeEach(() => {
  jest.useFakeTimers();
  mockRecognize.mockClear();
});
afterEach(() => jest.useRealTimers());

it('sends the release home and measures nothing', async () => {
  mockExtra.appVariant = 'release';
  await render(<DevHandwritingBench />);
  expect(screen.getByText('redirect:/')).toBeTruthy();
  await act(() => jest.advanceTimersByTimeAsync(1000));
  expect(mockRecognize).not.toHaveBeenCalled();
});

it('measures every tenth character of the pack on the development variant, and shows the times', async () => {
  mockExtra.appVariant = 'development';
  await render(<DevHandwritingBench />);
  await act(() => jest.advanceTimersByTimeAsync(1000));
  expect(mockRecognize).toHaveBeenCalledTimes(297);
  expect(screen.getByTestId('dev-handwriting-result').props.children).toMatch(/^n=297 build=\d+ms p50=\d+(\.\d)?ms p95=\d+(\.\d)?ms top1=\d+(\.\d)?% top5=\d+(\.\d)?%$/);
});
