import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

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
    expect(svg).toContain('汉');
    expect(svg).toContain('#067a60');
    expect(svg).toMatch(/prefers-color-scheme: dark/u);
  });

  it('shares a 1200×630 card with Vietnamese alt text', () => {
    expect(shareImageSize).toEqual({ width: 1200, height: 630 });
    expect(shareImageAlt).toMatch(/^Hán Lộ/u);
  });
});
