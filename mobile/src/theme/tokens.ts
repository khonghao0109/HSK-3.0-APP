import { Easing } from 'react-native';

/** Q549, Q551: the light side of the web's `--lp-*` (frontend learner-shell.css). New code takes these through `semantic`. */
const mint = {
  bg: '#f7fcfa',
  band: '#edf7f3',
  faint: '#e3f2ec',
  line: '#d5e8e0',
  grid: '#cfe5dc',
  control: '#6b7f79',
  muted: '#51606a',
} as const;

/**
 * Values from docs/ui_reference/shared/css/tokens.css (mockup design tokens), except cream, sand and stone: those old names
 * now lead to the mint palette, for the screens whose wave has not come yet (docs/product/ui-sync-waves.md); M-Z removes them.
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
  blue100: '#e5eefc',
  blue800: '#1f4f9c',
  jade50: '#effaf6',
  cream50: mint.bg,
  cream100: mint.band,
  cream200: mint.grid,
  amber500: '#f5b40a',
  amber100: '#fff4d6',
  amberText: '#7a5300',
  amberLine: '#f0d49a',
  // The edge and the fold of the level badge (web `--prx-gold`, `--prx-fold`).
  gold300: '#eebf72',
  gold500: '#c9964a',
  slate200: '#e2e7ee',
  paper: '#ffffff',
  /** Behind a video picture. */
  black: '#000000',
  /** The subtitle band under a video. */
  navy950: '#071430',
  violet300: '#b7a3fb',
  orange700: '#b4561a',
  sand300: mint.line,
  sand400: mint.grid,
  stone500: mint.control,
  stone600: mint.muted,
  stone700: mint.muted,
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
  /** Soft navy under white words laid on a picture (camera buttons, video length). */
  scrimStrong: 'rgba(11, 28, 70, 0.7)',
} as const;

export const semantic = {
  surfaceCanvas: mint.bg,
  surfaceCard: color.paper,
  /** A note or a quiet block on the canvas. */
  surfaceBand: mint.band,
  /** Behind the chosen or current item. */
  surfaceFaint: mint.faint,
  textStrong: color.navy900,
  textBody: '#2a2f45',
  textMuted: mint.muted,
  textSubtle: mint.control,
  // 6.5:1 on white; textSubtle is 4.2:1.
  textPlaceholder: mint.muted,
  // jade700 is 4:1 on the canvas; small text needs 4.5:1.
  textBrand: color.jade800,
  borderDefault: mint.line,
  borderStrong: mint.grid,
  // Q429: input borders and the off switch track reach 3:1.
  borderControl: mint.control,
  trackOn: color.jade600,
  trackOff: color.slate500,
  // Q74: primary buttons of the welcome/auth flow use jade-800 (5.3:1 with white).
  actionPrimary: color.jade800,
  /** Deletes something: its words, its icon, its button. */
  danger: color.red700,
  focus: color.jade700,
  /** Page headers and app bars (Q551: navy is a text colour only). */
  surfaceHeader: mint.band,
  /** Words and icons on actionPrimary. */
  onAction: color.paper,
  /** Ring of a sound button while it plays. */
  ringSpeaking: 'rgba(30, 100, 224, 0.18)',
} as const;

/** The video player and its subtitle band: dark in both themes, like any player. */
export const player = {
  frame: color.black,
  camera: '#111111',
  band: color.navy950,
  text: color.paper,
  textSoft: color.navy100,
  /** Q572 karaoke on the band: the word being read (6.9:1) and the words still to come (8.5:1 on navy950). */
  textNow: color.jade500,
  textNext: 'rgba(231, 235, 245, 0.72)',
  /** The round play button over the picture. */
  button: 'rgba(255, 255, 255, 0.92)',
  /** The play icon on that button. */
  icon: color.navy900,
} as const;

/** Fills that keep their colour in both themes because white words or icons sit on them. */
export const fixedFill = {
  /** Round sound buttons (review card, listen pad). */
  sound: color.blue600,
  /** "Bỏ theo dõi" and other destructive confirms. */
  danger: color.red800,
  /** The assistant's question bubble and send button. */
  question: color.violet600,
  onFill: color.paper,
} as const;

/** Lines of the 田字格 under a character (web --sand-300 at 90%). */
export const cellGrid = 'rgba(232, 228, 222, 0.9)';

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 20, pill: 999 } as const;

/** Height of the large button and of inputs (mockup `--btn-height`, `--input-height`). */
export const CONTROL_HEIGHT = 52;

/** Web `--elev-1…3` (proposal §1.3) in the green of `--lp-shadow`: React Native has no layered shadow. */
export const elevation = {
  e1: { shadowColor: '#0b3c32', shadowOpacity: 0.05, shadowRadius: 7, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  e2: { shadowColor: '#0b3c32', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: 4 },
  e3: { shadowColor: '#0b3c32', shadowOpacity: 0.16, shadowRadius: 15, shadowOffset: { width: 0, height: 10 }, elevation: 8 },
} as const;

/** A white card on the canvas. */
export const card = { borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard, ...elevation.e1 } as const;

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
  // Half a breath of a loading skeleton.
  skeleton: 800,
  stroke: 500,
  // One of the 18 strokes of 汉路 on the welcome screen: 2.9 s in all.
  ink: 160,
  rise: 8,
  // Between two parts of a page that come in one after the other.
  stagger: 60,
  // Only the flashcard: with `ease` it is past half of its turn after two frames.
  standard: Easing.bezier(0.2, 0, 0, 1),
  // Q551: the web's `--lp-ease`, for everything that appears or follows a value.
  ease: Easing.bezier(0.16, 1, 0.3, 1),
} as const;

/** Local colours of `.m03` (Tra từ, Ôn tập) in mobile/css/m03.css. */
export const m03 = {
  line: mint.line,
  lineSoft: mint.faint,
  ink: color.navy900,
  jade: color.jade800,
  jadeLine: '#a9dcc6',
  sunken: mint.band,
  grayButton: mint.control,
  blueSoft: '#e4eaf8',
  blueInk: '#1a4cae',
} as const;

/** Tiles of the home screen's "Khám phá" (Q1): a soft ground and the icon's ink. */
export const exploreTile = {
  amber: { bg: '#fdf0d5', fg: '#b26a00' },
  red: { bg: '#fde4df', fg: '#c8283a' },
  blue: { bg: color.blue100, fg: color.blue600 },
} as const;

/** The 米 grid of the writing board (ux-a.css `.uxa-board__grid--solid`, `--uxa-grid`). */
export const hanziGrid = { solid: '#e7c3be', dashed: '#d9a8a2' } as const;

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
