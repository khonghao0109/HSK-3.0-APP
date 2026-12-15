import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

type Metrics = {
  spacing: number;
  hex: number;
  weight: number;
  upper: number;
  fontSize: number;
  transitionAll: number;
};

const SPACING =
  /^(padding|margin|gap|row-gap|column-gap|padding-(?:top|bottom|left|right|inline|block)(?:-start|-end)?|margin-(?:top|bottom|left|right|inline|block)(?:-start|-end)?)\s*:\s*([^;]+);?/u;

/** `12px` → 12, `0.75rem` → 12; anything else (var(), %, auto) → null. */
function px(token: string): number | null {
  const match = /^(-?[\d.]+)(px|rem|em)$/u.exec(token);
  if (!match) return null;
  const value = Number(match[1]);
  return match[2] === 'rem' || match[2] === 'em' ? value * 16 : value;
}

/**
 * UI-UP Pha 1: the six counts of the unslop `scan.mjs`
 * (docs/reviews/unslop-2026-11/README.md), same line-by-line rules, so the
 * numbers here match the review tables. Comments are not stripped (as there).
 */
function cssMetrics(source: string): Metrics {
  const m: Metrics = {
    spacing: 0,
    hex: 0,
    weight: 0,
    upper: 0,
    fontSize: 0,
    transitionAll: 0,
  };
  for (const line of source.split('\n')) {
    const t = line.trim();
    const spacing = SPACING.exec(t);
    if (spacing) {
      const offGrid = (spacing[2] ?? '').split(/\s+/u).some((tok) => {
        const v = px(tok);
        return v !== null && Math.abs(v) > 2 && Math.abs(v % 4) > 0.001;
      });
      if (offGrid) m.spacing += 1;
    }
    if (
      !/^--[\w-]+\s*:/u.test(t) &&
      /#[0-9a-fA-F]{3,8}\b/u.test(t) &&
      !/url\(/u.test(t)
    )
      m.hex += 1;
    if (/font-weight\s*:\s*(700|800|900|bold)/u.test(t)) m.weight += 1;
    if (/text-transform\s*:\s*uppercase/u.test(t)) m.upper += 1;
    const size = /font-size\s*:\s*([\d.]+(?:px|rem))/u.exec(t);
    const v = size?.[1] ? px(size[1]) : null;
    if (v !== null && (v < 12 || Math.abs(v - Math.round(v)) > 0.01))
      m.fontSize += 1;
    if (/transition\s*:\s*all\b/u.test(t)) m.transitionAll += 1;
  }
  return m;
}

describe('cssMetrics', () => {
  it('counts padding/margin/gap off the 4px grid, ignoring ≤ 2px and zero', () => {
    expect(
      cssMetrics(
        [
          'padding: 13px;',
          'gap: 12px;',
          'margin: 0 2px;',
          'margin-top: -11px;',
          'padding: 0.75rem 1.1rem;',
        ].join('\n'),
      ).spacing,
    ).toBe(3);
  });

  it('counts raw hex outside token declarations', () => {
    expect(
      cssMetrics('--x: #fff;\ncolor: #b3261e;\nbackground: url(#a);').hex,
    ).toBe(1);
  });

  it('counts weight ≥ 700, uppercase, odd or < 12px font sizes and transition: all', () => {
    const m = cssMetrics(
      [
        'font-weight: 700;',
        'font-weight: 600;',
        'text-transform: uppercase;',
        'font-size: 11px;',
        'font-size: 12.5px;',
        'font-size: 0.75rem;',
        'transition: all 200ms;',
      ].join('\n'),
    );
    expect(m).toMatchObject({
      weight: 1,
      upper: 1,
      fontSize: 2,
      transitionAll: 1,
    });
  });
});

/**
 * Ceilings measured after UI-UP Pha 1 (`scan.mjs` on every CSS file under `src`).
 * New CSS may only lower them; lower a number here when a later pha cleans up.
 */
const CEILING: Metrics = {
  spacing: 57, // 2b2 pha 2: the course .crs-state card went to the shared state; 3a: as measured on 293420c1
  hex: 15, // 2a2: unit-screen hex to tokens (W-18); 2b1: the .fc-say #fff; 2b2: .crs-state #b3261e
  weight: 40, // 3b: consent kicker and title, .profile__h2 (P-04); 3a: two AI Ops headings (A-05); 2a1: path trail; 2a2: 17 unit-screen 700s on Latin text (W-13); 2b2: placement kickers + picked label (Q435); assistant + course kickers, .crs-state h2
  upper: 0, // 3b: the consent kicker (P-04); UI-UP 2a2: the unit kicker; 2b2: placement kickers, then the two assistant ones (Q435)
  fontSize: 3, // UI-UP 2a2: .done-stat h2 0.71rem (W-15)
  transitionAll: 0,
};

describe('CSS metrics of frontend/src', () => {
  it('do not grow past the UI-UP Pha 1 ceilings', () => {
    const root = resolve(process.cwd(), 'src');
    const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.css'))
      .sort();
    expect(files.length).toBeGreaterThan(0);
    const total: Metrics = {
      spacing: 0,
      hex: 0,
      weight: 0,
      upper: 0,
      fontSize: 0,
      transitionAll: 0,
    };
    for (const file of files) {
      const m = cssMetrics(readFileSync(join(root, file), 'utf8'));
      for (const key of Object.keys(total) as (keyof Metrics)[])
        total[key] += m[key];
    }
    for (const key of Object.keys(total) as (keyof Metrics)[])
      expect(total[key], key).toBeLessThanOrEqual(CEILING[key]);
  });
});
