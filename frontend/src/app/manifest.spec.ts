import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { HAN_LO_STROKES } from './han-lo-strokes';
import manifest from './manifest';
import { shareImageAlt, shareImageSize } from './share-image';

describe('L-P17 (Q552): app icon, manifest, theme colour and share card', () => {
  it('names the app and uses the mint colours', () => {
    const m = manifest();
    expect(m.short_name).toBe('Hán Lộ');
    expect(m.theme_color).toBe('#067a60');
    expect(m.background_color).toBe('#f7fcfa');
    expect(m.icons).toEqual([
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
    ]);
  });

  it('draws the 汉 tile in mint, with a dark side', () => {
    const svg = readFileSync(resolve(__dirname, 'icon.svg'), 'utf8');
    // Drawn from the five strokes of 汉, so no font is needed.
    expect(svg).not.toMatch(/<text/u);
    expect(svg.match(/<path /gu)).toHaveLength(5);
    expect(svg).toContain(HAN_LO_STROKES['汉'][0]);
    expect(svg).toContain('#067a60');
    expect(svg).toMatch(/prefers-color-scheme: dark/u);
  });

  it('keeps the strokes of 汉路 unchanged from the mobile copy', () => {
    const mobile = readFileSync(
      resolve(__dirname, '../../../mobile/src/ui/han-lo-strokes.ts'),
      'utf8',
    );
    for (const d of [...HAN_LO_STROKES['汉'], ...HAN_LO_STROKES['路']])
      expect(mobile).toContain(d);
    expect(HAN_LO_STROKES['汉']).toHaveLength(5);
  });

  it('shares a 1200×630 card with Vietnamese alt text', () => {
    expect(shareImageSize).toEqual({ width: 1200, height: 630 });
    expect(shareImageAlt).toMatch(/^Hán Lộ/u);
  });
});
