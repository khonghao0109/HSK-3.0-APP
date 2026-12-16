import { Easing } from 'react-native';

/**
 * Values copied from docs/ui_reference/shared/css/tokens.css (mockup design tokens).
 * Only the tokens the M7.7a screens use; add more as later screens need them.
 */
export const color = {
  navy900: '#0b1c46',
  navy100: '#e7ebf5',
  jade800: '#067a60',
  jade700: '#028e6a',
  jade600: '#0ea286',
  jade500: '#19b394',
  jade200: '#bfe9dc',
  jade100: '#dff4ed',
  blue600: '#1e64e0',
  jade50: '#effaf6',
  cream50: '#fefaf2',
  cream100: '#f8f2e6',
  cream200: '#efe7d8',
  amber500: '#f5b40a',
  amber100: '#fff4d6',
  amberText: '#7a5300',
  slate200: '#e2e7ee',
  paper: '#ffffff',
  sand300: '#e8e4de',
  sand400: '#d9d3ca',
  stone500: '#8a8079',
  stone600: '#6b625c',
  stone700: '#5a5252',
  slate500: '#6b7686',
  slate700: '#3c4757',
  // AI (web --violet-*); violet700 is for text on violet100.
  violet100: '#efebfd',
  violet600: '#7b61d9',
  violet700: '#5a43b8',
  cinnabar500: '#e2553a',
  cinnabar600: '#d4502b',
  // For small text: cinnabar600 is 4.2:1 on white.
  cinnabar700: '#b4431f',
  red600: '#e0453a',
  // Web --text-danger: 5.4:1 on white; red600 is 4.1:1.
  red700: '#c0392b',
  red800: '#b3261e',
  red100: '#fdeceb',
  alertErrorText: '#9b2a22',
  alertErrorBorder: '#f6c9c4',
  scrim: 'rgba(11, 28, 70, 0.45)',
} as const;

export const semantic = {
  surfaceCanvas: color.cream50,
  surfaceCard: color.paper,
  textStrong: color.navy900,
  textBody: '#2a2f45',
  textMuted: color.stone600,
  textSubtle: color.stone500,
  // 5.9:1 on white; textSubtle is 3.9:1.
  textPlaceholder: color.stone600,
  // jade700 is 4:1 on cream; small text needs 4.5:1.
  textBrand: color.jade800,
  borderDefault: color.sand300,
  borderStrong: color.sand400,
  // Q429: input borders and the off switch track reach 3:1.
  borderControl: color.stone500,
  trackOff: color.slate500,
  // Q74: primary buttons of the welcome/auth flow use jade-800 (5.3:1 with white).
  actionPrimary: color.jade800,
  focus: color.jade700,
} as const;

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 20, pill: 999 } as const;

/** Height of the large button and of inputs (mockup `--btn-height`, `--input-height`). */
export const CONTROL_HEIGHT = 52;

/** Web `--elev-1…3` (proposal §1.3): React Native has no layered shadow. */
export const elevation = {
  e1: { shadowColor: '#14182b', shadowOpacity: 0.05, shadowRadius: 7, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  e2: { shadowColor: '#14182b', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: 4 },
  e3: { shadowColor: color.navy900, shadowOpacity: 0.16, shadowRadius: 15, shadowOffset: { width: 0, height: 10 }, elevation: 8 },
} as const;

/** Web `--dur-*`, `--ease-*`, `--rise` (proposal §1.3), in ms and points. */
export const motion = {
  fast: 150,
  base: 200,
  slow: 300,
  // Q430: the dots of a finished lesson or unit; with the delay 850 of the 900 ms allowed.
  dots: 700,
  dotsDelay: 150,
  iconDelay: 50,
  // Not entrances: half a beat of the recording pulse, one stroke of the writing board.
  pulse: 450,
  stroke: 500,
  rise: 8,
  standard: Easing.bezier(0.2, 0, 0, 1),
  decelerate: Easing.bezier(0, 0, 0, 1),
  emphasized: Easing.bezier(0.05, 0.7, 0.1, 1),
} as const;

/** Local colours of `.m03` (Tra từ, Ôn tập) in mobile/css/m03.css. */
export const m03 = {
  line: '#e9e7e4',
  lineSoft: '#efedea',
  ink: '#101528',
  jade: color.jade800,
  jadeLine: '#a9dcc6',
  sunken: '#f6f5f2',
  grayButton: color.stone500,
  blueSoft: '#e4eaf8',
  blueInk: '#1a4cae',
} as const;

/** m03.css heat 1–5 of the review calendar; the darkest carries white digits. */
export const reviewHeat = ['transparent', '#e3f4eb', '#d2ebde', '#a7dcc4', '#5bc298', color.jade800] as const;

/** 1rem = 16px in the mockup. */
export const fontSize = { xs: 12, sm: 13, md: 15, base: 16, lg: 18, xl: 22, xxl: 28 } as const;

/** Minimum touch target (iOS HIG 44pt, mockup `.icon-btn` 2.75rem). */
export const MIN_TOUCH = 44;
export const LEARNER_MAX_WIDTH = 480;

/**
 * Font families loaded by src/app/_layout.tsx (keys of FONT_ASSETS). Custom fonts carry their weight
 * in the family name, so use these instead of fontWeight. If loading fails the platform falls back
 * to its system font.
 */
export const font = {
  sans: 'Inter_400Regular',
  sansMedium: 'Inter_500Medium',
  sansSemiBold: 'Inter_600SemiBold',
  sansBold: 'Inter_700Bold',
  serifBold: 'NotoSerif_700Bold',
  cnSerif: 'NotoSerifSC_500Medium',
} as const;

// Android pads Noto Serif SC to its bounding box (about 2.86em); iOS does not (K0 of M7.7b Pha 2c).
export const hanText = { fontFamily: font.cnSerif, includeFontPadding: false } as const;
