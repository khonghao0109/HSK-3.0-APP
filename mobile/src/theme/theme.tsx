import { createContext, useContext, type ReactNode } from 'react';
import { StyleSheet, useColorScheme, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';

import { card, cellGrid, color, elevation, exploreTile, hanziGrid, m03, player, reviewHeat, semantic } from './tokens';

/**
 * Q552 (M-D, PO 21/12/2026: way B): the app follows the system's light or dark setting at once, also while open.
 * tokens.ts keeps the light values; this file adds the dark ones and hands either side to a screen through
 * `useTheme()` or `makeStyles()`. Dark mint follows the web's `light-dark()` side of `--lp-*` (learner-shell.css).
 */
export type Scheme = 'light' | 'dark';

const mintDark = {
  bg: '#0a1a1c',
  band: '#0e2225',
  card: '#12292c',
  faint: '#17353a',
  line: '#26474a',
  grid: '#29494d',
  control: '#7d9994',
  muted: '#9fb6b1',
  text: '#c9dbd6',
  ink: '#ecf7f3',
  accent: '#62d3b6',
} as const;

type Palette = { readonly [K in keyof typeof color]: string };
type Inks<T> = { readonly [K in keyof T]: string };

/**
 * The same names as `color`, for the dark side. A name keeps its role: a light ground (…100, …50) becomes a dark
 * one, an ink (…700, …800, navy900, amberText) a light one. `paper` stays white: it is the word on a coloured fill,
 * never a page or card ground (those are `semantic.surfaceCard`).
 */
const darkColor: Palette = {
  navy900: mintDark.ink,
  navy100: '#1b2c3f',
  jade800: mintDark.accent,
  jade700: mintDark.accent,
  jade600: '#3fc4a3',
  jade500: '#19b394',
  jade200: '#1f4a43',
  jade100: '#1d4640',
  blue600: '#7aa6ff',
  blue100: '#182a48',
  blue800: '#9bbcff',
  jade50: '#163331',
  cream50: mintDark.bg,
  cream100: mintDark.band,
  cream200: mintDark.grid,
  amber500: '#f5b40a',
  amber100: '#3a2f12',
  amberText: '#f3d08a',
  amberLine: '#6b5521',
  gold300: '#b8924f',
  gold500: '#e0b46a',
  slate200: '#2c3a40',
  paper: '#ffffff',
  black: '#000000',
  navy950: '#071430',
  violet300: '#7d68c9',
  orange700: '#e08a52',
  sand300: mintDark.line,
  sand400: mintDark.grid,
  stone500: mintDark.control,
  stone600: mintDark.muted,
  stone700: mintDark.muted,
  slate500: '#8b97a6',
  slate700: '#c1cbd5',
  violet100: '#272144',
  violet600: '#9c86f0',
  violet700: '#c3b5ff',
  cinnabar500: '#f07a60',
  cinnabar600: '#ef7f5f',
  cinnabar700: '#f29a80',
  red600: '#f0776d',
  red700: '#ff8a80',
  red800: '#ff9d94',
  red100: '#3a1d1d',
  alertErrorText: '#ffb4ab',
  alertErrorBorder: '#6b2e2a',
  scrim: 'rgba(0, 0, 0, 0.55)',
  scrimStrong: 'rgba(0, 0, 0, 0.7)',
};

const darkSemantic: Inks<typeof semantic> = {
  surfaceCanvas: mintDark.bg,
  surfaceCard: mintDark.card,
  surfaceBand: mintDark.band,
  surfaceFaint: mintDark.faint,
  textStrong: mintDark.ink,
  textBody: mintDark.text,
  textMuted: mintDark.muted,
  textSubtle: mintDark.control,
  textPlaceholder: mintDark.muted,
  textBrand: mintDark.accent,
  borderDefault: mintDark.line,
  borderStrong: mintDark.grid,
  borderControl: mintDark.control,
  trackOn: '#19b394',
  trackOff: '#5d6f6b',
  actionPrimary: mintDark.accent,
  danger: darkColor.red700,
  focus: mintDark.accent,
  surfaceHeader: mintDark.band,
  // Dark words on the light accent: white on #62d3b6 is under 2:1.
  onAction: '#06231d',
  ringSpeaking: 'rgba(122, 166, 255, 0.25)',
};

const shadow = (opacity: number, radius: number, y: number, android: number) =>
  ({ shadowColor: '#000000', shadowOpacity: opacity, shadowRadius: radius, shadowOffset: { width: 0, height: y }, elevation: android }) as const;
const darkElevation = { e1: shadow(0.35, 7, 4, 2), e2: shadow(0.4, 12, 8, 4), e3: shadow(0.5, 15, 10, 8) };

type Shadow = { shadowColor: string; shadowOpacity: number; shadowRadius: number; shadowOffset: { width: number; height: number }; elevation: number };
export type Theme = {
  scheme: Scheme;
  color: Palette;
  semantic: Inks<typeof semantic>;
  elevation: { e1: Shadow; e2: Shadow; e3: Shadow };
  card: Shadow & { borderWidth: number; borderColor: string; backgroundColor: string };
  m03: Inks<typeof m03>;
  exploreTile: { readonly [K in keyof typeof exploreTile]: { bg: string; fg: string } };
  hanziGrid: { solid: string; dashed: string };
  reviewHeat: readonly string[];
  cellGrid: string;
  player: typeof player;
  /** Colours of the welcome drawing (welcome-art.ts) to swap for this side; the red sun stays. */
  welcomeArt: Readonly<Record<string, string>>;
};

const light: Theme = { scheme: 'light', color, semantic, elevation, card, m03, exploreTile, hanziGrid, reviewHeat, cellGrid, player, welcomeArt: { '#fefaf2': semantic.surfaceCanvas } };

const dark: Theme = {
  scheme: 'dark',
  color: darkColor,
  semantic: darkSemantic,
  elevation: darkElevation,
  card: { borderWidth: 1, borderColor: darkSemantic.borderDefault, backgroundColor: darkSemantic.surfaceCard, ...darkElevation.e1 },
  m03: {
    line: mintDark.line,
    lineSoft: mintDark.faint,
    ink: mintDark.ink,
    jade: mintDark.accent,
    jadeLine: '#2f6b5c',
    sunken: mintDark.band,
    grayButton: mintDark.control,
    blueSoft: '#182a48',
    blueInk: '#9bbcff',
  },
  exploreTile: {
    amber: { bg: '#3a2f12', fg: '#f3c060' },
    red: { bg: '#3a1d1d', fg: '#ff8a8a' },
    blue: { bg: darkColor.blue100, fg: darkColor.blue600 },
  },
  hanziGrid: { solid: '#6b3a36', dashed: '#5a3330' },
  reviewHeat: ['transparent', '#123a33', '#17493f', '#1f5f51', '#1f6b5a', mintDark.accent],
  cellGrid: 'rgba(60, 90, 85, 0.9)',
  player,
  welcomeArt: {
    '#fefaf2': mintDark.bg,
    '#f8f2e6': mintDark.card,
    '#e2e7ee': mintDark.line,
    '#cfd6e0': mintDark.grid,
    '#fde8e1': '#3a1d1d',
    '#fff4d6': '#3a2f12',
    '#8a93a1': mintDark.control,
    '#6b7686': mintDark.muted,
    '#3c4757': mintDark.text,
    '#14182b': mintDark.ink,
  },
};

export const THEMES: Record<Scheme, Theme> = { light, dark };

const ThemeContext = createContext<Theme>(light);

/** Follows the system setting and switches at once; without it (tests) everything is light. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return <ThemeContext.Provider value={THEMES[scheme]}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);

/**
 * `StyleSheet.create` for both sides: `const useStyles = makeStyles((t) => ({ … t.semantic.surfaceCard … }))`
 * at module level, then `const styles = useStyles()` in the component. Each side is built once.
 */
export function makeStyles<S extends Record<string, ViewStyle | TextStyle | ImageStyle>>(factory: (theme: Theme) => S) {
  const built: Partial<Record<Scheme, Readonly<S>>> = {};
  return function useStyles(): Readonly<S> {
    const theme = useTheme();
    return (built[theme.scheme] ??= StyleSheet.create(factory(theme)));
  };
}
