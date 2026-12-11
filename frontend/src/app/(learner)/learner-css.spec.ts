import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const css = readFileSync(
  resolve(process.cwd(), 'src/app/(learner)/learner.css'),
  'utf8',
);

describe('learner.css percent classes', () => {
  it('defines .pct-0 … .pct-100, each setting --value and --value-ratio to its own share', () => {
    const rules = [
      ...css.matchAll(
        /\.learner-app \.pct-(\d+) \{\s*--value: (\d+)%;\s*--value-ratio: ([\d.]+);\s*\}/gu,
      ),
    ].map((match) => [Number(match[1]), Number(match[2]), Number(match[3])]);
    expect(rules).toEqual(
      Array.from({ length: 101 }, (_, index) => [index, index, index / 100]),
    );
  });

  it('UI-UP 2a2: a progress fill is full width and scales with transform, not width (Q423)', () => {
    const fill =
      /\.learner-app \.progress > span \{([^}]*)\}/u.exec(css)?.[1] ?? '';
    expect(fill).toMatch(/width: 100%;/u);
    expect(fill).toMatch(/transform: scaleX\(var\(--value-ratio, 0\)\);/u);
    expect(fill).toMatch(/transform-origin: left;/u);
    expect(fill).toMatch(/transition: transform /u);
    expect(fill).not.toMatch(/var\(--value,|transition: width/u);
  });
});

/** Every declaration with the selector and enclosing @-rules it sits in. */
function declarations(source: string) {
  const out: { decl: string; selector: string; atRules: string[] }[] = [];
  const stack: string[] = [];
  let buffer = '';
  for (const char of source.replace(/\/\*[\s\S]*?\*\//gu, '')) {
    if (char === '{') {
      stack.push(buffer.trim());
      buffer = '';
    } else if (char === ';' || char === '}') {
      const decl = buffer.trim();
      const selector = stack.at(-1) ?? '';
      if (decl)
        out.push({
          decl,
          selector,
          atRules: stack.filter((s) => s.startsWith('@')),
        });
      buffer = '';
      if (char === '}') stack.pop();
    } else buffer += char;
  }
  return out;
}

const webCss = readFileSync(
  resolve(process.cwd(), 'src/app/(learner)/learner-web.css'),
  'utf8',
);

describe('lượt 8–9 detail rules', () => {
  it('draws the 田字格 grid only in the per-character cells of the three large-Hanzi spots', () => {
    const allowed =
      '.learner-app :is(.fc-hz, .word__hz, .dict-item--top .dict-item__hz) .tzg-cell::before';
    const uses = [...declarations(css), ...declarations(webCss)].filter(
      ({ decl }) => decl.includes('var(--tzg-mask)'),
    );
    expect(uses.length).toBeGreaterThan(0);
    for (const { selector } of uses)
      expect(selector.replace(/\s+/gu, ' ')).toBe(allowed);
  });

  it('keeps every 田字格 cell 1:1 and scoped to the three spots', () => {
    const cellRules = [...declarations(css), ...declarations(webCss)].filter(
      ({ selector }) => selector.includes('.tzg-cell'),
    );
    expect(cellRules.length).toBeGreaterThan(0);
    for (const { selector } of cellRules)
      expect(selector.replace(/\s+/gu, ' ')).toMatch(
        /^\.learner-app (:is\(\.fc-hz, \.word__hz, \.dict-item--top \.dict-item__hz\)|\.word-web__hero \.word__(hz|head))/u,
      );
    const cell = declarations(webCss)
      .filter(
        ({ selector }) =>
          selector.replace(/\s+/gu, ' ') ===
          '.learner-app :is(.fc-hz, .word__hz, .dict-item--top .dict-item__hz) .tzg-cell',
      )
      .map(({ decl }) => decl);
    expect(cell).toEqual(
      expect.arrayContaining([
        'inline-size: 1.25em',
        'block-size: 1.25em',
        'aspect-ratio: 1',
      ]),
    );
    // Hero cells stay one row in reading order: no 2×2 grid.
    expect(
      declarations(webCss).filter(
        ({ selector, decl }) =>
          selector.includes('.word-web__hero .word__hz') &&
          decl.startsWith('grid-template-columns'),
      ),
    ).toEqual([]);
  });
});

const learnerDir = resolve(process.cwd(), 'src/app/(learner)');
const allLearnerCss = readdirSync(learnerDir, {
  recursive: true,
  encoding: 'utf8',
})
  .filter((file) => file.endsWith('.css'))
  .map((file) => ({
    file,
    source: readFileSync(resolve(learnerDir, file), 'utf8'),
  }));
const tokens = Object.fromEntries(
  declarations(css)
    .filter(
      ({ selector, atRules }) =>
        selector === '.learner-app' && atRules.length === 0,
    )
    .filter(({ decl }) => decl.startsWith('--'))
    .map(({ decl }) => {
      const colon = decl.indexOf(':');
      return [decl.slice(0, colon), decl.slice(colon + 1).trim()];
    }),
);
const ruleDecls = (selector: string) =>
  declarations(css)
    .filter((d) => d.selector === selector && d.atRules.length === 0)
    .map(({ decl }) => decl);

describe('UI-UP Pha 1 tokens', () => {
  it('Q428: primary buttons are jade-800 from the token, with no local overrides', () => {
    expect(tokens['--action-primary']).toBe('var(--jade-800)');
    expect(tokens['--action-primary-hover']).toBe('var(--jade-900)');
    const overrides = allLearnerCss.flatMap(({ file, source }) =>
      declarations(source)
        .filter(
          ({ selector, decl }) =>
            /\.btn--primary\b/u.test(selector) &&
            /^background(-color)?:/u.test(decl),
        )
        .map(({ selector }) => `${file}: ${selector.replace(/\s+/gu, ' ')}`),
    );
    expect(overrides).toEqual([
      'learner.css: .learner-app .btn--primary',
      'learner.css: .learner-app .btn--primary:hover',
    ]);
  });

  it('Q429: control borders and the off switch track reach 3:1', () => {
    expect(tokens['--border-control']).toBe('var(--stone-500)');
    expect(ruleDecls('.learner-app .input')).toContain(
      'border: 1px solid var(--border-control)',
    );
    expect(tokens['--control-track-off']).toBe('var(--slate-500)');
    expect(ruleDecls('.learner-app .switch span')).toContain(
      'background: var(--control-track-off)',
    );
  });

  it('has the motion tokens of the proposal', () => {
    expect(tokens).toMatchObject({
      '--dur-instant': '100ms',
      '--dur-slow': '300ms',
      '--dur-celebrate': '900ms',
      '--stagger-step': '20ms',
      '--rise': '8px',
      '--ease-standard': 'cubic-bezier(0.2, 0, 0, 1)',
      '--ease-decelerate': 'cubic-bezier(0, 0, 0, 1)',
      '--ease-accelerate': 'cubic-bezier(0.3, 0, 1, 1)',
      '--ease-emphasized-decelerate': 'cubic-bezier(0.05, 0.7, 0.1, 1)',
    });
  });

  it('W-26: reduced motion also cancels animation delays', () => {
    const reduced = declarations(css).filter(
      ({ atRules, selector }) =>
        atRules.includes('@media (prefers-reduced-motion: reduce)') &&
        selector.includes('.learner-app *'),
    );
    expect(reduced.map(({ decl }) => decl)).toContain(
      'animation-delay: 0ms !important',
    );
  });
});

describe('learner-motion.css (Q423)', () => {
  const motion = readFileSync(
    resolve(learnerDir, 'learner-motion.css'),
    'utf8',
  );
  const decls = declarations(motion);

  it('attaches every animation only when motion is not reduced', () => {
    const attached = decls.filter(({ decl }) => decl.startsWith('animation'));
    expect(attached.length).toBeGreaterThan(0);
    for (const { selector, atRules } of attached)
      expect(atRules, selector).toEqual([
        '@media (prefers-reduced-motion: no-preference)',
      ]);
  });

  it('moves only transform and opacity', () => {
    const inKeyframes = decls.filter(({ atRules }) =>
      atRules.some((rule) => rule.startsWith('@keyframes')),
    );
    expect(inKeyframes.length).toBeGreaterThan(0);
    for (const { decl } of inKeyframes)
      expect(decl.split(':')[0]).toMatch(/^(transform|opacity)$/u);
  });

  it('is loaded by the learner layout', () => {
    const layout = readFileSync(resolve(learnerDir, 'layout.tsx'), 'utf8');
    expect(layout).toContain("import './learner-motion.css';");
  });

  const animationOf = (selector: string) =>
    decls.find(
      ({ selector: s, decl }) =>
        s.replace(/\s+/gu, ' ') === selector && decl.startsWith('animation:'),
    )?.decl ?? '';
  /** `300ms` or `var(--dur-slow)` (a token of learner.css) in milliseconds. */
  const ms = (value: string): number => {
    const token = /^var\((--[\w-]+)\)$/u.exec(value)?.[1];
    const raw = token ? (tokens[token] ?? '') : value;
    return Number(/^(\d+)ms$/u.exec(raw)?.[1] ?? Number.NaN);
  };

  it('UI-UP 2a2: entrances keep only their first frame (fill-mode backwards)', () => {
    for (const selector of [
      '.learner-app .mo-page-in',
      '.learner-app .mo-stagger > *',
      '.learner-app .mo-feedback',
      '.learner-app .mo-feedback-icon',
      '.learner-app .done-medal:has(+ .done-burst)',
      '.learner-app .done-burst > i',
      '.learner-app .lu-done .done-stat__score',
    ])
      expect(animationOf(selector), selector).toMatch(/ backwards$/u);
  });

  it('Q430: medal pop and dots end within 900ms', () => {
    const [, , medalDur] =
      /^animation: (mo-medal)\s+(\S+)\s/u.exec(
        animationOf('.learner-app .done-medal:has(+ .done-burst)'),
      ) ?? [];
    const [, , dotDur, dotDelay] =
      /^animation: (mo-burst)\s+(\S+)\s+\S+\s+(\S+)\s+backwards$/u.exec(
        animationOf('.learner-app .done-burst > i'),
      ) ?? [];
    expect(ms(medalDur ?? '')).toBe(300);
    expect(ms(dotDur ?? '') + ms(dotDelay ?? '')).toBeLessThanOrEqual(900);
  });

  it('Q430: the dots are invisible unless animated (reduced motion: no dots)', () => {
    const dot = declarations(css).filter(
      ({ selector, atRules }) =>
        selector.replace(/\s+/gu, ' ') === '.learner-app .done-burst > i' &&
        atRules.length === 0,
    );
    expect(dot.map(({ decl }) => decl)).toContain('opacity: 0');
    const burst = declarations(css).find(
      ({ selector }) =>
        selector.replace(/\s+/gu, ' ') === '.learner-app .done-burst',
    );
    expect(burst).toBeDefined();
    expect(
      declarations(css)
        .filter(
          ({ selector }) =>
            selector.replace(/\s+/gu, ' ') === '.learner-app .done-burst',
        )
        .map(({ decl }) => decl),
    ).toContain('pointer-events: none');
  });
});
