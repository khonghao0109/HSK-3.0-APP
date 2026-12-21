/** M-D (Q552): both sides of the palette keep AA — 4.5:1 for words, 3:1 for icons, control edges and the focus ring. */
import { THEMES, type Scheme, type Theme } from '../theme/theme';

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const grounds = (t: Theme) => ({
  canvas: t.semantic.surfaceCanvas,
  card: t.semantic.surfaceCard,
  band: t.semantic.surfaceBand,
  faint: t.semantic.surfaceFaint,
  header: t.semantic.surfaceHeader,
});

describe.each(['light', 'dark'] as Scheme[])('%s palette', (scheme) => {
  const t = THEMES[scheme];

  it.each(['textStrong', 'textBody', 'textMuted', 'textBrand', 'textPlaceholder', 'danger'] as const)('%s reads at 4.5:1 on every ground', (word) => {
    for (const ground of Object.values(grounds(t))) expect(contrast(t.semantic[word], ground)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['borderControl', 'focus', 'trackOn', 'textSubtle'] as const)('%s reaches 3:1 on the canvas and on a card', (edge) => {
    expect(contrast(t.semantic[edge], t.semantic.surfaceCanvas)).toBeGreaterThanOrEqual(3);
    expect(contrast(t.semantic[edge], t.semantic.surfaceCard)).toBeGreaterThanOrEqual(3);
  });

  it('puts readable words on the primary action', () => {
    expect(contrast(t.semantic.onAction, t.semantic.actionPrimary)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ['amberText', 'amber100'],
    ['alertErrorText', 'red100'],
    ['violet700', 'violet100'],
    ['blue800', 'blue100'],
    ['navy900', 'navy100'],
    ['jade800', 'jade50'],
    ['slate700', 'slate200'],
  ] as const)('%s reads at 4.5:1 on %s', (ink, ground) => {
    expect(contrast(t.color[ink], t.color[ground])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['amber', 'red', 'blue'] as const)('the %s explore tile icon reaches 3:1', (tone) => {
    expect(contrast(t.exploreTile[tone].fg, t.exploreTile[tone].bg)).toBeGreaterThanOrEqual(3);
  });

  it('reads the day numbers of the review calendar on every heat level', () => {
    for (const level of [1, 2, 3, 4]) expect(contrast(t.m03.ink, t.reviewHeat[level]!)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.semantic.onAction, t.reviewHeat[5]!)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps the video player dark with white words', () => {
    expect(contrast(t.player.text, t.player.band)).toBeGreaterThanOrEqual(4.5);
  });
});

it('the dark side has a value for every light name', () => {
  for (const group of ['color', 'semantic', 'm03'] as const) {
    expect(Object.keys(THEMES.dark[group]).sort()).toEqual(Object.keys(THEMES.light[group]).sort());
  }
});
