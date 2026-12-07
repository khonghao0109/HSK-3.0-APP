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
  jade200: '#bfe9dc',
  jade100: '#dff4ed',
  blue600: '#1e64e0',
  jade50: '#effaf6',
  cream50: '#fefaf2',
  cream100: '#f8f2e6',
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
  cinnabar600: '#d4502b',
  red600: '#e0453a',
  // Web --text-danger: 5.4:1 on white; red600 is 4.1:1.
  red700: '#c0392b',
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
  textBrand: color.jade700,
  borderDefault: color.sand300,
  borderStrong: color.sand400,
  // Q74: primary buttons of the welcome/auth flow use jade-800 (5.3:1 with white).
  actionPrimary: color.jade800,
  focus: color.jade700,
} as const;

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 20, pill: 999 } as const;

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
