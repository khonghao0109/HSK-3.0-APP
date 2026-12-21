/** M-D (PO way B): the app takes the system's side and switches at once when it changes. */
import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import * as RN from 'react-native';

import { fixedFill, player } from '../theme/tokens';
import { makeStyles, THEMES, ThemeProvider, useTheme } from '../theme/theme';
import { Button } from '../ui/button';
import { RootCrash } from '../ui/system-screens';
import { VideoTile } from '../ui/video-tile';

jest.mock('expo-router', () => ({ router: { replace: jest.fn() }, useCanGoBack: () => false }));

const scheme = jest.spyOn(RN, 'useColorScheme');
afterAll(() => scheme.mockRestore());

const useStyles = makeStyles(({ semantic }) => ({ word: { color: semantic.textStrong } }));
function Probe() {
  const styles = useStyles();
  const { scheme: side } = useTheme();
  return <Text testID="probe" style={styles.word}>{side}</Text>;
}

it('is light without a provider', async () => {
  await render(<Probe />);
  expect(screen.getByTestId('probe').props.style).toMatchObject({ color: THEMES.light.semantic.textStrong });
});

it('follows the system to dark and back without a restart', async () => {
  scheme.mockReturnValue('dark');
  const view = await render(<ThemeProvider><Probe /></ThemeProvider>);
  expect(screen.getByText('dark').props.style).toMatchObject({ color: THEMES.dark.semantic.textStrong });
  scheme.mockReturnValue('light');
  await view.rerender(<ThemeProvider><Probe /></ThemeProvider>);
  expect(screen.getByText('light').props.style).toMatchObject({ color: THEMES.light.semantic.textStrong });
});

it('swaps the welcome drawing inks only on the dark side', () => {
  expect(Object.keys(THEMES.light.welcomeArt)).toEqual(['#fefaf2']);
  expect(THEMES.dark.welcomeArt['#cfd6e0']).toBe(THEMES.dark.semantic.borderStrong);
});

const flat = (style: unknown) => RN.StyleSheet.flatten(style as RN.StyleProp<RN.ViewStyle & RN.TextStyle>);

describe('screens on the dark side (review dark)', () => {
  beforeEach(() => scheme.mockReturnValue('dark'));

  it('the primary button keeps readable words', async () => {
    await render(<ThemeProvider><Button label="Tiếp tục" onPress={() => undefined} /></ThemeProvider>);
    const label = screen.getByText('Tiếp tục');
    expect(flat(label.props.style)?.color).toBe(THEMES.dark.semantic.onAction);
    expect(flat(screen.getByRole('button').props.style)?.backgroundColor).toBe(THEMES.dark.semantic.actionPrimary);
  });

  it('a video tile keeps its fixed fill under white words', async () => {
    await render(<ThemeProvider><VideoTile id={0} text="你好" durationMs={null} /></ThemeProvider>);
    expect(flat(screen.getByText('你好').props.style)?.color).toBe(player.text);
    expect(fixedFill.onFill).toBe(player.text);
  });

  it('the root crash screen, outside the layout, takes the dark canvas itself', async () => {
    await render(<RootCrash error={new Error('x')} retry={async () => undefined} />);
    expect(JSON.stringify(screen.toJSON())).toContain(THEMES.dark.semantic.surfaceCanvas);
    expect(JSON.stringify(screen.toJSON())).not.toContain(THEMES.light.semantic.surfaceCanvas);
  });
});
