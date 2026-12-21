/** M-D (PO way B): the app takes the system's side and switches at once when it changes. */
import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import * as RN from 'react-native';

import { makeStyles, THEMES, ThemeProvider, useTheme } from '../theme/theme';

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
