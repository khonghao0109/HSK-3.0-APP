/** Điều khoản and Quyền riêng tư (M2.1f): the whole text, for everyone (Q444), asking the server nothing. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Linking } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import PrivacyScreen from '../app/privacy';
import TermsScreen from '../app/terms';
import { parseLegalMarkdown, type LegalInline } from '../legal/legal-markdown';
import { LEGAL_TEXT } from '../legal/legal-text.generated';

jest.mock('expo-router', () => ({ router: { back: jest.fn(), canGoBack: jest.fn(() => true), replace: jest.fn(), push: jest.fn() } }));

afterEach(() => jest.restoreAllMocks());

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };
const show = (Screen: typeof PrivacyScreen) =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <Screen />
    </SafeAreaProvider>,
  );
const plain = (parts: LegalInline[]) => parts.map((part) => part.text).join('');

it.each([
  ['terms', TermsScreen],
  ['privacy', PrivacyScreen],
] as const)('%s: every heading, sentence and table cell of the text is on the screen', async (type, Screen) => {
  const fetched = jest.spyOn(globalThis, 'fetch');
  await show(Screen);
  const blocks = parseLegalMarkdown(LEGAL_TEXT[type]);
  expect(screen.getAllByRole('header').slice(1).map((header) => header.props.children)).toEqual(
    blocks.flatMap((block) => (block.kind === 'heading' ? [block.text] : [])),
  );
  const texts = blocks.flatMap((block) => {
    if (block.kind === 'paragraph') return [plain(block.content)];
    if (block.kind === 'list') return block.items.map(plain);
    return block.kind === 'table' ? [...block.head, ...block.rows.flat()].map(plain) : [];
  });
  for (const text of texts) expect(screen.getAllByText(text).length).toBeGreaterThan(0);
  expect(fetched).not.toHaveBeenCalled();
});

it('hides the bullets from screen readers', async () => {
  await show(PrivacyScreen);
  expect(screen.queryAllByText('•')).toHaveLength(0);
  expect(screen.getAllByText('•', { includeHiddenElements: true }).length).toBeGreaterThan(20);
});

it('opens the other document in the app and an outside link in the browser', async () => {
  const opened = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await show(TermsScreen);
  await act(async () => void fireEvent.press(screen.getByText('Chính sách bảo mật')));
  expect(jest.mocked(router.push)).toHaveBeenCalledWith('/privacy');
  await act(async () => void fireEvent.press(screen.getByText('CC BY-SA 4.0')));
  expect(opened).toHaveBeenCalledWith('https://creativecommons.org/licenses/by-sa/4.0/');
});
