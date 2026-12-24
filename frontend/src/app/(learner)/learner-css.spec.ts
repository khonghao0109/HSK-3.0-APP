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

describe('L-F1: the old palette points to the colours of the home page', () => {
  const shell = readFileSync(resolve(learnerDir, 'learner-shell.css'), 'utf8');
  const all: Record<string, string> = { ...tokens };
  for (const { selector, decl, atRules } of declarations(`${webCss}${shell}`))
    if (
      selector === '.learner-app' &&
      atRules.length === 0 &&
      decl.startsWith('--')
    )
      all[decl.slice(0, decl.indexOf(':'))] = decl
        .slice(decl.indexOf(':') + 1)
        .trim();

  /** Hex of a token on one side, through `var()` and `light-dark()`. */
  const hex = (name: string, side: 0 | 1): string => {
    const value = all[name] ?? '';
    const ref = /^var\((--[\w-]+)\)$/u.exec(value)?.[1];
    if (ref) return hex(ref, side);
    const pair = /^light-dark\((#[0-9a-f]{6}), (#[0-9a-f]{6})\)$/u.exec(value);
    const found = pair?.[side + 1] ?? value;
    expect(found, name).toMatch(/^#[0-9a-f]{6}$/u);
    return found;
  };
  const luminance = (color: string) => {
    const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
      const c = parseInt(color.slice(at, at + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (one: string, two: string, side: 0 | 1) => {
    const [low = 0, high = 0] = [one, two]
      .map((name) => luminance(hex(name, side)))
      .sort((a, b) => a - b);
    return (high + 0.05) / (low + 0.05);
  };

  it.each([
    ['light', 0],
    ['dark', 1],
  ] as const)(
    'review L-P2…L-P8: the text of wrong answers, trial tags, calendar and volume tags keeps AA in the %s theme',
    (_, side) => {
      // The calendar steps are declared on the review page.
      for (const { decl } of declarations(
        readFileSync(
          resolve(learnerDir, 'learn/review/review-overview.css'),
          'utf8',
        ),
      ).filter(({ decl }) => decl.startsWith('--rvo-heat')))
        all[decl.slice(0, decl.indexOf(':'))] = decl
          .slice(decl.indexOf(':') + 1)
          .trim();
      const pairs: Array<[string, string]> = [
        ['--ex-wrong-chip-text', '--feedback-wrong-bg'],
        ['--ex-wrong-chip-text', '--lp-card'],
        ['--action-primary-text', '--ex-wrong-text'],
        ['--action-primary-text', '--ex-wrong-chip-text'],
        ['--state-icon-warn-fg', '--state-icon-warn-bg'],
        ['--lp-ink', '--rvo-heat-1'],
        ['--lp-ink', '--rvo-heat-2'],
        ['--lp-ink', '--rvo-heat-3'],
        ['--rvo-heat-4-text', '--rvo-heat-4'],
        ['--rvo-heat-5-text', '--rvo-heat-5'],
      ];
      for (const [text, back] of pairs)
        expect(
          contrast(text, back, side),
          `${text} on ${back}`,
        ).toBeGreaterThanOrEqual(4.5);
      // .crs-vol: its text on 12% of --action-danger over the card (color-mix in sRGB).
      const mix = [1, 3, 5]
        .map((at) =>
          Math.round(
            parseInt(hex('--action-danger', side).slice(at, at + 2), 16) *
              0.12 +
              parseInt(hex('--lp-card', side).slice(at, at + 2), 16) * 0.88,
          )
            .toString(16)
            .padStart(2, '0'),
        )
        .join('');
      const vol = [
        luminance(hex('--action-danger-hover', side)),
        luminance(`#${mix}`),
      ].sort((x, y) => x - y);
      expect(
        ((vol[1] ?? 0) + 0.05) / ((vol[0] ?? 0) + 0.05),
        '.crs-vol',
      ).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each([
    ['light', 0],
    ['dark', 1],
  ] as const)(
    'Q556: the light phone title bar keeps AA in the %s theme',
    (_, side) => {
      expect(contrast('--mbar-ink', '--mbar-bg', side)).toBeGreaterThanOrEqual(
        4.5,
      );
      // The focus ring of its buttons (jade-700) on the bar: 3:1.
      expect(contrast('--jade-700', '--mbar-bg', side)).toBeGreaterThanOrEqual(
        3,
      );
    },
  );

  it.each([
    ['light', 0],
    ['dark', 1],
  ] as const)(
    'L-Z: the shared danger text and ink-700 keep AA on the card in the %s theme',
    (_, side) => {
      expect(
        contrast('--text-danger', '--lp-card', side),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast('--text-danger', '--red-100', side),
      ).toBeGreaterThanOrEqual(4.5);
      expect(contrast('--ink-700', '--lp-card', side)).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(
        contrast('--exam-green-text', '--lp-card', side),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast('--exam-green-text', '--lp-bg', side),
      ).toBeGreaterThanOrEqual(4.5);
    },
  );

  it('L-Z: a dark page under the frame, and icon marks that follow the theme', () => {
    const shell = readFileSync(
      resolve(learnerDir, 'learner-shell.css'),
      'utf8',
    );
    expect(shell).toMatch(
      /html:has\(\.learner-app\) \{[^}]*background: light-dark\(#f6f8fa, #0a1a1c\)/u,
    );
    // A filled icon draws its mark in the card colour: white on a near-white
    // dark-theme circle would vanish.
    const layout = readFileSync(resolve(learnerDir, 'layout.tsx'), 'utf8');
    expect(layout).not.toContain('stroke="var(--white)"');
  });

  it('L-Z: the root 404 and global error follow the system theme', () => {
    const root = readFileSync(resolve(learnerDir, '../styles.css'), 'utf8');
    expect(root).toMatch(
      /html:not\(:has\(\.learner-app\)\):has\(\.state-page\) \{\s*color-scheme: light dark;/u,
    );
  });

  it('Q556: no phone title bar of the lesson, path, course, dictionary, review or legal pages is navy', () => {
    const bars = allLearnerCss.flatMap(({ file, source }) =>
      declarations(source)
        .filter(({ selector }) =>
          /\.(appbar|m02-head|m02-bar|path-head|w-mbar|exl-mbar|exl-trophy|exi-mbar|exr-mbar|vid-mbar|vidp-bar|ext-bar__row)\b/u.test(
            selector,
          ),
        )
        .filter(({ decl }) =>
          /var\(--(surface-brand|navy-9\d0|m03-navy|text-on-brand|white)\)|rgb\(255 255 255/u.test(
            decl,
          ),
        )
        .map(({ selector, decl }) => `${file}: ${selector} ${decl}`),
    );
    expect(bars).toEqual([]);
    expect(tokens['--mbar-bg']).toBe('var(--lp-card)');
  });

  it('has a light and a dark side for every colour of the old palette', () => {
    // Navy 700–950: only ever a dark surface, the same in both themes.
    const fixed = /^--navy-(?:700|8\d0|950)/u;
    const old = Object.keys(tokens).filter(
      (name) =>
        /^--(?:navy|jade|cream|sand|stone|ink|paper)\b/u.test(name) &&
        !fixed.test(name),
    );
    expect(old.length).toBeGreaterThan(20);
    for (const name of old)
      expect(tokens[name], name).toMatch(/var\(--lp-|^light-dark\(/u);
  });

  it.each([
    ['light', 0],
    ['dark', 1],
  ] as const)('keeps AA in the %s theme', (_, side) => {
    const surfaces = [
      '--surface-canvas',
      '--surface-card',
      '--surface-sunken',
      '--surface-success',
      '--jade-100',
    ];
    const text = ['--text-strong', '--text-body', '--text-muted', '--jade-800'];
    for (const surface of surfaces)
      for (const name of text)
        expect(
          contrast(name, surface, side),
          `${name} on ${surface}`,
        ).toBeGreaterThanOrEqual(4.5);
    // L-P4a: right and wrong answers.
    for (const tone of ['ok', 'wrong'])
      expect(
        contrast(`--feedback-${tone}-text`, `--feedback-${tone}-bg`, side),
        `feedback ${tone}`,
      ).toBeGreaterThanOrEqual(4.5);
    for (const tone of ['', '-danger', '-warn'])
      expect(
        contrast(`--state-icon${tone}-fg`, `--state-icon${tone}-bg`, side),
        `state icon${tone}`,
      ).toBeGreaterThanOrEqual(4.5);
    for (const name of ['--text-on-brand-muted', '--text-on-brand-accent'])
      expect(
        contrast(name, '--surface-brand', side),
        name,
      ).toBeGreaterThanOrEqual(4.5);
    for (const name of ['--action-danger', '--action-danger-hover'])
      expect(
        contrast('--action-danger-text', name, side),
        name,
      ).toBeGreaterThanOrEqual(4.5);
    for (const name of ['--action-primary', '--action-primary-hover'])
      expect(
        contrast('--action-primary-text', name, side),
        name,
      ).toBeGreaterThanOrEqual(4.5);
    // WCAG 1.4.11: edges of controls, icons and the focus ring.
    for (const surface of surfaces)
      for (const name of ['--border-control', '--jade-700', '--jade-600'])
        expect(
          contrast(name, surface, side),
          `${name} on ${surface}`,
        ).toBeGreaterThanOrEqual(3);
  });

  /**
   * Review pre-merge: a colour that is the same in both themes, put on a
   * background that changes (or the reverse), loses its contrast on one side.
   * Every rule of the learner CSS that sets a text colour is checked on both
   * sides: against its own background, else against the card and the page.
   */
  it('review pre-merge: print stays light over a dark choice; the video focus ring shows on navy', () => {
    const shell = readFileSync(
      resolve(learnerDir, 'learner-shell.css'),
      'utf8',
    );
    const print = declarations(shell).filter(
      ({ atRules, decl }) =>
        atRules.includes('@media print') && decl === 'color-scheme: light',
    );
    expect(print.map(({ selector }) => selector)).toEqual([
      'html:has(.learner-app:is([data-theme], :not([data-theme])))',
    ]);
    // Same weight as html:has(.learner-app[data-theme='dark']), and later: it wins.
    expect(shell.indexOf('@media print')).toBeGreaterThan(
      shell.indexOf("html:has(.learner-app[data-theme='dark'])"),
    );
    expect(hex('--on-navy-focus', 1)).toBe('#62d3b6');
    const navy = luminance('#0b1c46');
    expect(
      (luminance('#62d3b6') + 0.05) / (navy + 0.05),
    ).toBeGreaterThanOrEqual(3);
  });

  it('review pre-merge: no text colour of the learner CSS falls below AA in either theme', () => {
    const named: Record<string, string> = {
      white: '#ffffff',
      black: '#000000',
    };
    const expand = (h: string) =>
      h.length === 4 ? `#${[...h.slice(1)].map((c) => c + c).join('')}` : h;
    /** [light, dark] hex of a colour value, or null when not one opaque colour. */
    const sides = (raw: string): [string, string] | null => {
      const value = raw
        .replace(/\s*!important$/u, '')
        .trim()
        .toLowerCase();
      if (named[value]) return [named[value], named[value]];
      if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/u.test(value))
        return [expand(value), expand(value)];
      const rgb =
        /^rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)(?:\s*[/,]\s*([\d.]+%?))?\)$/u.exec(
          value,
        );
      if (rgb) {
        const alpha = rgb[4]
          ? rgb[4].endsWith('%')
            ? parseFloat(rgb[4]) / 100
            : parseFloat(rgb[4])
          : 1;
        if (alpha < 0.9) return null;
        const h = `#${[rgb[1], rgb[2], rgb[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
        return [h, h];
      }
      const ref = /^var\((--[\w-]+)(?:,\s*(.+))?\)$/u.exec(value);
      if (ref) {
        const name = ref[1] ?? '';
        if (all[name] !== undefined) return sides(all[name] ?? '');
        return ref[2] ? sides(ref[2]) : null;
      }
      const pair = /^light-dark\((.+)\)$/u.exec(value);
      if (pair) {
        let depth = 0;
        let cut = -1;
        const body = pair[1] ?? '';
        for (let i = 0; i < body.length; i += 1) {
          if (body[i] === '(') depth += 1;
          else if (body[i] === ')') depth -= 1;
          else if (body[i] === ',' && depth === 0) cut = i;
        }
        if (cut < 0) return null;
        const light = sides(body.slice(0, cut));
        const dark = sides(body.slice(cut + 1));
        return light && dark ? [light[0], dark[1]] : null;
      }
      return null;
    };
    const ratio = (one: string, two: string) => {
      const [low = 0, high = 0] = [luminance(one), luminance(two)].sort(
        (a, b) => a - b,
      );
      return (high + 0.05) / (low + 0.05);
    };
    const card = sides('var(--lp-card)');
    const page = sides('var(--lp-bg)');
    if (!card || !page) throw new Error('no page tokens');
    // Kept on purpose, with the reason.
    const EXEMPT = new Set([
      // A disabled option: WCAG 1.4.3 does not apply to inactive controls.
      ".learner-app .ex.ext .uxb-opt[aria-disabled='true']",
      // The background is set by another rule (the key has no background):
      // a decorative hanzi behind the hero of / (aria-hidden);
      '&::before',
      // the cursor ring over a primary button;
      "&[data-on='primary']",
      // the sent time inside the learner's --action-primary bubble;
      '.learner-app .ast-msg__sent',
      // the web override of the chip, whose fill is in the base rule.
      "@media (min-width: 1024px) .learner-app .sw-chip[aria-current='true']",
      // Large text without its own size: the accent word inherits the serif
      // title (1.8125rem and --fs-2xl, 28–29px), 3:1 applies and is met (4,0).
      '.learner-app .auth__title span',
      '@media (min-width: 1024px) .learner-app .w-public .auth__title span',
      // The hero hanzi of / is 96px and more (WCAG large text, 3,7:1).
      '.lp2-stage__hanzi',
    ]);
    const found: string[] = [];
    for (const { file, source } of allLearnerCss) {
      const rules = new Map<string, Record<string, string>>();
      for (const { selector, decl, atRules } of declarations(source)) {
        if (
          atRules.some((at) => /print|forced-colors|prefers-contrast/u.test(at))
        )
          continue;
        const colon = decl.indexOf(':');
        const prop = decl.slice(0, colon).trim();
        if (
          ![
            'color',
            'background',
            'background-color',
            'font-size',
            'font-weight',
          ].includes(prop)
        )
          continue;
        const key = `${atRules.join(' ')} ${selector.replace(/\s+/gu, ' ')}`;
        const rule = rules.get(key) ?? {};
        rule[prop.startsWith('background') ? 'background' : prop] = decl
          .slice(colon + 1)
          .trim();
        rules.set(key, rule);
      }
      for (const [key, rule] of rules) {
        if (!rule.color) continue;
        const text = sides(rule.color);
        if (!text) continue;
        const back = rule.background ? sides(rule.background) : null;
        const fixed = text[0] === text[1];
        const pairs: Array<[string, string, string]> = back
          ? [
              ['light', text[0], back[0]],
              ['dark', text[1], back[1]],
            ]
          : rule.background
            ? []
            : [
                // A light text colour sits on a dark surface its parent draws
                // (navy heroes, footers): not checked against the light card.
                ...(luminance(text[0]) > 0.5
                  ? []
                  : ([
                      ['light card', text[0], card[0]],
                      ['light page', text[0], page[0]],
                    ] as Array<[string, string, string]>)),
                ['dark card', text[1], card[1]],
                ['dark page', text[1], page[1]],
              ];
        // Icons, art and marks are graphics: 3:1 (WCAG 1.4.11).
        const last = key.split(' ').at(-1) ?? '';
        // Large text (24px, or 18.66px bold) needs 3:1 (WCAG 1.4.3).
        const px = (size?: string): number => {
          const ref = /^var\((--[\w-]+)\)$/u.exec(size ?? '')?.[1];
          if (ref) return px(all[ref]);
          const m = /^([\d.]+)(px|rem)$/u.exec(size ?? '');
          return m ? Number(m[1]) * (m[2] === 'rem' ? 16 : 1) : 0;
        };
        const bold = /^(bold|[7-9]00)$/u.test(rule['font-weight'] ?? '');
        const large =
          px(rule['font-size']) >= 24 ||
          (bold && px(rule['font-size']) >= 18.66);
        const need =
          /__(art|img|icon|ico|dot|mark|check|ok)\b|__rec|^\.icon$|play/u.test(
            last,
          ) || large
            ? 3
            : 4.5;
        for (const [side, fg, bg] of pairs) {
          const value = ratio(fg, bg);
          if (value < need && !EXEMPT.has(key.trim()))
            found.push(
              `${file} | ${key.trim()} | ${side} ${fg} on ${bg} = ${value.toFixed(2)}`,
            );
        }
      }
    }
    expect(found).toEqual([]);
  });
});

describe('L-F2b3: shared parts are defined once', () => {
  const where = (pattern: RegExp) =>
    allLearnerCss.flatMap(({ file, source }) =>
      declarations(source)
        .filter(
          ({ selector, atRules }) =>
            pattern.test(selector.replace(/\s+/gu, ' ').trim()) &&
            !atRules.some((rule) => rule.includes('forced-colors')),
        )
        .map(({ decl }) => `${file}: ${decl}`),
    );

  it('every progress bar is empty in --progress-track', () => {
    expect(tokens['--progress-track']).toBe('var(--lp-faint)');
    const tracks = where(/\.progress$/u).filter((one) =>
      /: background:/u.test(one),
    );
    expect(tracks.length).toBeGreaterThan(0);
    for (const one of tracks)
      expect(one).toMatch(/: background: var\(--progress-track\)$/u);
  });

  it('one pager and one card frame', () => {
    expect(where(/^\.learner-app \.(sw|vid)-pager$/u)).toEqual([]);
    expect(where(/^\.learner-app \.pager$/u)).toContain(
      'learner-states.css: display: flex',
    );
    expect(
      where(/\.w-card$/u).filter((one) => /: (border|background):/u.test(one)),
    ).toEqual([
      'learner-web.css: background: var(--surface-card)',
      'learner-web.css: border: 1px solid var(--border-default)',
    ]);
  });

  it('icon buttons tint with their own colour, so they also work on navy', () => {
    expect(tokens['--icon-btn-hover-bg']).toBe(
      'color-mix(in srgb, currentcolor 10%, transparent)',
    );
  });
});

describe('L-P2: courses and the path', () => {
  const sheets = allLearnerCss.filter(({ file }) =>
    ['learner.css', 'learner-web.css', 'learn/courses/courses.css'].includes(
      file,
    ),
  );
  const decls = sheets.flatMap(({ file, source }) =>
    declarations(source)
      .filter(({ selector }) => /\.(crs|path|trail)[\w-]*/u.test(selector))
      .map((one) => ({ ...one, file })),
  );

  it('keep the zigzag path and paint it from the tokens: no fixed colour, slate or white', () => {
    expect(decls.length).toBeGreaterThan(50);
    expect(
      decls
        .filter(
          ({ decl, atRules }) =>
            !atRules.some((rule) => rule.includes('forced-colors')) &&
            /#[0-9a-f]{3,6}\b|var\(--(slate|white|cinnabar)-?/iu.test(decl),
        )
        .map(({ file, selector, decl }) => `${file}: ${selector} ${decl}`),
    ).toEqual([]);
  });

  it('fill the chosen level, done lessons and their buttons with the primary colours', () => {
    const filled = decls.filter(({ decl }) =>
      decl.startsWith('background: var(--action-primary)'),
    );
    expect(filled.length).toBeGreaterThanOrEqual(5);
  });
});

describe('L-P3: lesson page and lesson complete', () => {
  it('paint their calls to action with the primary colours', () => {
    for (const selector of [
      '.learner-app .lesson-cta',
      '.learner-app .done-btn--primary',
    ]) {
      expect(ruleDecls(selector), selector).toContain(
        'background: var(--action-primary)',
      );
      expect(ruleDecls(selector), selector).toContain(
        'color: var(--action-primary-text)',
      );
    }
  });
});

describe('L-P4a: the practice player', () => {
  const motion = declarations(
    readFileSync(resolve(learnerDir, 'learner-motion.css'), 'utf8'),
  );

  it('marks wrong answers with the feedback tokens, never a fixed red', () => {
    for (const selector of [
      '.learner-app .ls-opt.is-wrong',
      '.learner-app .mt-cell.is-wrong',
      '.learner-app .m02-feedback--wrong',
    ])
      expect(ruleDecls(selector).join(';'), selector).toMatch(
        /var\(--feedback-wrong-bg\)/u,
      );
    expect(
      declarations(css)
        .filter(({ selector }) =>
          /\.(ls-opt|mt-cell|pr-chip|m02-feedback|ex-check|ex-error)/u.test(
            selector,
          ),
        )
        .filter(({ decl }) => /var\(--(red|slate)-/u.test(decl))
        .map(({ selector, decl }) => `${selector} ${decl}`),
    ).toEqual([]);
  });

  it('changes state in 200ms at most, only when motion is allowed', () => {
    const player = motion.filter(({ selector }) =>
      /\.(ls-opt|mt-cell|pr-chip)\b/u.test(selector),
    );
    expect(player.length).toBeGreaterThan(0);
    for (const { decl, atRules } of player) {
      expect(atRules).toEqual([
        '@media (prefers-reduced-motion: no-preference)',
      ]);
      expect(decl).not.toMatch(/\b(3|4|5|6|7|8|9)\d\dms\b|var\(--dur-slow\)/u);
    }
  });
});

describe('L-P4b, L-P5: lesson unit pages, speaking, writing board, pronunciation check', () => {
  const units = declarations(
    readFileSync(resolve(learnerDir, 'learner-lesson-units.css'), 'utf8'),
  ).filter(({ selector }) => /\.(g-|pc__|lu-|word__rec)/u.test(selector));

  it('take every colour from a token with a light and a dark side', () => {
    expect(units.length).toBeGreaterThan(10);
    expect(
      units
        .filter(
          ({ decl, atRules }) =>
            !atRules.some((rule) => rule.includes('forced-colors')) &&
            /#[0-9a-f]{3,6}\b|var\(--(red|blue|amber|white)-?/iu.test(decl),
        )
        .map(({ selector, decl }) => `${selector} ${decl}`),
    ).toEqual([]);
    for (const name of [
      '--rec',
      '--rec-bg',
      '--info',
      '--info-bg',
      '--info-text',
      '--tint-violet',
      '--tint-violet-bg',
      '--tint-amber-bg',
    ])
      expect(tokens[name], name).toMatch(/^light-dark\(/u);
  });
});

describe('L-P6a: review and the card session', () => {
  const overview = declarations(
    readFileSync(
      resolve(learnerDir, 'learn/review/review-overview.css'),
      'utf8',
    ),
  );
  const session = declarations(css).filter(({ selector }) =>
    /\.(rv|fc)[-_]|\.ex\.rv/u.test(selector),
  );

  it('take every colour from a token with a light and a dark side', () => {
    const fixed = [...overview, ...session].filter(
      ({ decl, atRules }) =>
        !atRules.some((rule) => rule.includes('forced-colors')) &&
        /#[0-9a-f]{3,6}\b|var\(--(white|blue|slate)-?|rgb\((?!255 255 255 \/ 70%)/iu.test(
          decl.replace(/light-dark\([^)]*\)/gu, ''),
        ),
    );
    expect(fixed.map(({ selector, decl }) => `${selector} ${decl}`)).toEqual(
      [],
    );
  });

  it('keep five steps of the calendar, each with a dark side', () => {
    const heat = overview.filter(({ decl }) => /^--rvo-heat-\d:/u.test(decl));
    expect(heat).toHaveLength(5);
    for (const { decl } of heat) expect(decl).toMatch(/light-dark\(/u);
  });
});

describe('L-P6b: mistakes book and its session', () => {
  it('take every colour from a token with a light and a dark side', () => {
    const mistakes = declarations(
      readFileSync(
        resolve(
          process.cwd(),
          'src/features/learner-mistakes/learner-mistakes.css',
        ),
        'utf8',
      ),
    );
    expect(mistakes.length).toBeGreaterThan(50);
    expect(
      mistakes
        .filter(
          ({ decl, atRules }) =>
            !atRules.some((rule) => rule.includes('forced-colors')) &&
            /#[0-9a-f]{3,6}\b|var\(--(white|red|slate|blue)-?|rgb\(/iu.test(
              decl,
            ),
        )
        .map(({ selector, decl }) => `${selector} ${decl}`),
    ).toEqual([]);
  });
});

describe('L-P7a, L-P7b: dictionary search and word detail', () => {
  const search = [css, webCss].flatMap((source) =>
    declarations(source).filter(({ selector }) =>
      /\.dict[-_]|> \.dict|\.m03-menu|\.word[-_ .:[]|\.word$|\.badge--lv/u.test(
        selector,
      ),
    ),
  );

  it('points the m03 colours to the --lp-* tokens', () => {
    const m03 = declarations(css).filter(
      ({ decl, selector }) =>
        /^--m03-(?!font|navy)/u.test(decl) &&
        selector.includes('> .dict, > .word'),
    );
    expect(m03.length).toBe(10);
    for (const { decl } of m03) expect(decl).toMatch(/: var\(--(lp|info)/u);
  });

  it('has no fixed colour, and its filled parts read 4.5:1', () => {
    expect(
      search
        .filter(
          ({ selector, decl }) =>
            !/\.appbar/u.test(selector) &&
            // Mint (jade-600) is fine for an edge, not behind small text.
            /#[0-9a-f]{3,6}\b|var\(--(white|slate|blue)-?|^background:.*var\(--jade-600\)|rgb\(/iu.test(
              decl,
            ),
        )
        .map(({ selector, decl }) => `${selector} ${decl}`),
    ).toEqual([]);
  });
});

describe('L-P8: hanzi detail and Sổ từ', () => {
  it('take every colour from a token with a light and a dark side', () => {
    const pages = [
      'learn/dictionary/hanzi/[hanzi]/hanzi-detail.css',
      'learn/dictionary/saved/saved-words.css',
    ].flatMap((file) =>
      declarations(readFileSync(resolve(learnerDir, file), 'utf8')).map(
        (one) => ({ ...one, file }),
      ),
    );
    expect(pages.length).toBeGreaterThan(50);
    expect(
      pages
        .filter(
          ({ decl, atRules }) =>
            !atRules.some((rule) => rule.includes('forced-colors')) &&
            /#[0-9a-f]{3,6}\b|var\(--(white|slate|blue|cinnabar)-?|rgb\(/iu.test(
              decl,
            ),
        )
        .map(({ file, selector, decl }) => `${file}: ${selector} ${decl}`),
    ).toEqual([]);
  });
});

describe('UI-UP Pha 1 tokens', () => {
  it('Q428: primary buttons are jade-800 from the token, with no local overrides', () => {
    expect(tokens['--action-primary']).toBe('var(--jade-800)');
    expect(tokens['--action-primary-hover']).toBe('var(--jade-900)');
    const overrides = allLearnerCss.flatMap(({ file, source }) =>
      declarations(source)
        .filter(
          ({ selector, decl }) =>
            // W-01 (2b2): the exam submits are .btn--primary in markup.
            /\.btn--primary\b|\.(ext-qnav|uxb-takefoot)__submit\b|\.uxa-submit\b/u.test(
              selector,
            ) && /^(background(-color)?|border-color):/u.test(decl),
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
      '--enter-dur': '300ms',
      '--stagger-step': '40ms',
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

describe('UI-UP 2b1: flashcard flip (Q431)', () => {
  /** Top-level declarations of every rule whose selector list has `part`. */
  const fcDecls = (part: string) =>
    declarations(css)
      .filter(
        ({ selector, atRules }) =>
          atRules.length === 0 &&
          selector
            .split(',')
            .map((one) => one.replace(/\s+/gu, ' ').trim())
            .includes(part),
      )
      .map(({ decl }) => decl);

  it('stacks the two faces in one cell, each hiding its back', () => {
    expect(fcDecls('.learner-app .fc-turn')).toEqual(
      expect.arrayContaining(['display: grid', 'transform-style: preserve-3d']),
    );
    expect(fcDecls('.learner-app .fc-face')).toEqual(
      expect.arrayContaining([
        'grid-area: 1 / 1',
        '-webkit-backface-visibility: hidden',
        'backface-visibility: hidden',
      ]),
    );
    // perspective acts on the element's own children: the turning .fc-turn.
    expect(fcDecls('.learner-app .fc-card')).toContain('perspective: 1200px');
    expect(fcDecls('.learner-app .fc-hold')).not.toContain(
      'perspective: 1200px',
    );
    // One shrinkable column: a long nowrap word must not widen the card.
    expect(fcDecls('.learner-app .fc-turn')).toContain(
      'grid-template-columns: minmax(0, 1fr)',
    );
    expect(css).not.toMatch(/\.fc-face\[hidden\]/u);
  });

  it('turns the card and the back face over with rotateY', () => {
    expect(fcDecls('.learner-app .fc-face--back')).toContain(
      'transform: rotateY(180deg)',
    );
    expect(fcDecls('.learner-app .fc-scene.is-flipped .fc-turn')).toContain(
      'transform: rotateY(180deg)',
    );
  });

  it('has no transition outside learner-motion.css (reduced motion: instant)', () => {
    const outside = allLearnerCss
      .filter(({ file }) => file !== 'learner-motion.css')
      .flatMap(({ file, source }) =>
        declarations(source)
          .filter(
            ({ selector, decl }) =>
              (/\.fc-(card|turn|face)\b/u.test(selector) &&
                decl.startsWith('transition')) ||
              // UI-UP 2b2: assistant and courses files move nothing at all.
              (/^learn\/(assistant|courses)\//u.test(file) &&
                /^(transition|animation)/u.test(decl)),
          )
          .map(({ selector }) => `${file}: ${selector}`),
      );
    expect(outside).toEqual([]);
    for (const file of [
      'learn/assistant/assistant.css',
      'learn/courses/courses.css',
    ])
      expect(
        allLearnerCss.find((one) => one.file === file)?.source,
        file,
      ).not.toMatch(/@keyframes|prefers-reduced-motion/u);
  });
});

/** UI-UP 2b2, 2b3: where Thử lại parks focus (tabIndex -1), not a control. */
const PARKED =
  ".learner-app :is(.rv-body, .rvo, .done-title, .profile__privacy)[tabindex='-1']:focus";

describe('UI-UP 2b1: review and dictionary W-xx', () => {
  const files = [
    'learner.css',
    'learner-web.css',
    'learn/review/review-overview.css',
    'learn/dictionary/hanzi/[hanzi]/hanzi-detail.css',
  ].map((file) => ({
    file,
    decls: declarations(readFileSync(resolve(learnerDir, file), 'utf8')),
  }));
  const area = /\.(fc-|rv-|rvo|dict|word|hz-)/u;
  const split = (selector: string) =>
    selector
      .split(/,(?![^(]*\))/u)
      .map((one) => one.replace(/\s+/gu, ' ').trim());

  it('W-04: every focus ring that drops the outline has a forced-colors outline', () => {
    const forced = new Set(
      files.flatMap(({ decls }) =>
        decls
          .filter(
            ({ atRules, decl }) =>
              atRules.some((rule) => rule.includes('forced-colors: active')) &&
              decl === 'outline: 2px solid CanvasText',
          )
          .flatMap(({ selector }) => split(selector)),
      ),
    );
    const dropped = files.flatMap(({ decls }) =>
      decls
        .filter(
          ({ selector, decl, atRules }) =>
            ['outline: none', 'outline: 0'].includes(decl) &&
            !atRules.some((rule) => rule.includes('forced-colors')) &&
            /:focus/u.test(selector),
        )
        .flatMap(({ selector }) => split(selector))
        .filter((one) => area.test(one) && /:focus/u.test(one)),
    );
    expect(dropped.length).toBeGreaterThan(0);
    // The input's ring is drawn on its .dict-search box.
    const ring = (one: string) =>
      one.endsWith('.dict-search__input:focus')
        ? '.learner-app .dict-search:focus-within'
        : one;
    expect(dropped.filter((one) => !forced.has(ring(one)))).toEqual([]);
  });

  it('W-25: inputs and dictionary rows do not fade the focus ring in', () => {
    const fading = files.flatMap(({ file, decls }) =>
      decls
        .filter(
          ({ selector, decl }) =>
            split(selector).some((one) =>
              ['.learner-app .input', '.learner-app .dict-item'].includes(one),
            ) &&
            decl.startsWith('transition') &&
            decl.includes('box-shadow'),
        )
        .map(({ selector }) => `${file}: ${selector}`),
    );
    expect(fading).toEqual([]);
  });

  it('W-20: app-bar icon buttons of Tra từ, Chi tiết từ and Ôn tập are 44px (Q69)', () => {
    const heights = files.flatMap(({ decls }) =>
      decls
        .filter(
          ({ selector, decl }) =>
            /\.appbar \.icon-btn$/u.test(selector.trim()) &&
            /:has\(> \.(dict|rvo)/u.test(selector) &&
            decl.startsWith('height'),
        )
        .map(({ decl }) => decl),
    );
    expect(heights).toEqual(['height: 44px', 'height: 44px']);
  });

  it('W-08: the dictionary placeholder is not the 3,86:1 subtle text', () => {
    const placeholder = files
      .flatMap(({ decls }) => decls)
      .filter(({ selector }) =>
        selector.includes('.dict-search__input::placeholder'),
      )
      .map(({ decl }) => decl);
    expect(placeholder).toContain('color: var(--text-muted)');
    expect(placeholder).not.toContain('color: var(--text-subtle)');
  });

  it('W-22: the review session keeps focus clear of the sticky rating row', () => {
    const pad = files
      .flatMap(({ decls }) => decls)
      .filter(
        ({ selector, decl }) =>
          selector.includes(':has(') &&
          selector.includes('.fc-rate') &&
          decl.startsWith('scroll-padding-bottom'),
      );
    expect(pad).toHaveLength(1);
    expect(pad[0]?.atRules).toEqual(['@media (max-width: 1023px)']);
  });

  it('2b2: the containers Thử lại parks focus on draw no ring (not controls)', () => {
    // The learner ring is a box-shadow (.learner-app :focus-visible): both go.
    const parked = files
      .flatMap(({ decls }) => decls)
      .filter(
        ({ selector, atRules }) =>
          selector.replace(/\s+/gu, ' ') === PARKED &&
          !atRules.some((rule) => rule.includes('forced-colors')),
      )
      .map(({ decl }) => decl);
    expect(parked).toEqual(['outline: none', 'box-shadow: none']);
  });
});

describe('L-P13: video pages', () => {
  const decls = declarations(
    readFileSync(resolve(learnerDir, 'learn/videos/videos.css'), 'utf8'),
  );
  it('use --lp-* names and the pill radius token', () => {
    const old =
      /var\(--(cream|sand|jade-(?!9)|stone|slate|ink)\S*\)|var\(--paper\)|999px/u;
    expect(
      decls.filter(({ decl }) => old.test(decl)).map(({ decl }) => decl),
    ).toEqual([]);
  });
  it('lift the list card only when motion is allowed', () => {
    const lift = decls.filter(
      ({ selector, decl }) =>
        selector.includes('.vid-card:hover') && decl.startsWith('transform'),
    );
    expect(lift).toHaveLength(1);
    expect(lift[0]?.atRules.join(' ')).toContain(
      'prefers-reduced-motion: no-preference',
    );
  });
  it('slide the lines box only when motion is allowed, and keep it in its own scroll (Q574)', () => {
    const of = (prop: string) =>
      decls.filter(
        ({ selector, decl }) =>
          selector === '.learner-app .vid-lines__list' && decl.startsWith(prop),
      );
    const smooth = of('scroll-behavior');
    expect(smooth.map(({ decl }) => decl)).toEqual(['scroll-behavior: smooth']);
    expect(smooth[0]?.atRules.join(' ')).toContain(
      'prefers-reduced-motion: no-preference',
    );
    expect(of('overflow-y').map(({ decl }) => decl)).toEqual([
      'overflow-y: auto',
    ]);
    expect(of('overscroll-behavior').map(({ decl }) => decl)).toEqual([
      'overscroll-behavior: contain',
    ]);
  });
});

describe('L-P14: assistant', () => {
  const decls = declarations(
    readFileSync(resolve(learnerDir, 'learn/assistant/assistant.css'), 'utf8'),
  );
  it('keeps the h1 in a chat on narrow screens, hidden from sight only', () => {
    const head = decls.filter(({ selector }) =>
      selector.includes('.ast-list.is-secondary) .ast-pagehead'),
    );
    expect(head.map(({ decl }) => decl)).not.toContain('display: none');
    expect(head.map(({ decl }) => decl)).toContain('clip-path: inset(50%)');
  });

  it('has no navy bubble, hex colour or old palette name', () => {
    const bad =
      /surface-brand|var\(--white\)|#[0-9a-f]{3,6}\b|var\(--(cream|sand|jade|stone|slate|ink)-\d+\)|999px/u;
    expect(
      decls.filter(({ decl }) => bad.test(decl)).map(({ decl }) => decl),
    ).toEqual([]);
  });
});

describe('L-P15: profile and consent', () => {
  it('name colours by their --lp-* tokens', () => {
    const scope =
      /\.(profile|privacy-rights|privacy-switches|consent)([_ :.,[-]|$)/u;
    const old =
      /var\(--(cream|sand|jade|stone|slate|ink|navy)-\d+\)|var\(--paper\)|var\(--white\)|#[0-9a-f]{3,6}\b/u;
    const found = [
      'learner.css',
      'learner-web.css',
      'learner-web-legal.css',
    ].flatMap((file) =>
      declarations(readFileSync(resolve(learnerDir, file), 'utf8'))
        .filter(({ selector, decl }) => scope.test(selector) && old.test(decl))
        .map(({ selector, decl }) => `${file}: ${selector} ${decl}`),
    );
    expect(found).toEqual([]);
  });

  it('colours "Báo lỗi của tôi" from tokens', () => {
    const decls = declarations(
      readFileSync(
        resolve(
          process.cwd(),
          'src/features/content-report/content-report.css',
        ),
        'utf8',
      ),
    );
    const old =
      /var\(--(cream|sand|jade|stone|slate|ink|navy)-\d+\)|#[0-9a-f]{3,6}\b/u;
    expect(
      decls.filter(({ decl }) => old.test(decl)).map(({ decl }) => decl),
    ).toEqual([]);
  });
});

describe('L-P9…L-P17 dark theme: filled states and danger', () => {
  const files = [
    'learner.css',
    'learner-web.css',
    'learner-web-legal.css',
    'learn/exam/exam-list.css',
    'learn/exam/history/exam-history.css',
    'learn/exam/attempts/[attemptId]/review/exam-review.css',
    'learn/videos/videos.css',
  ];
  const own =
    /\.(exl|ehs|exi|exr|exv|ext|extr|vid|vidp|uxb|privacy-rights)[-_ :.[]/u;
  const rules = files.flatMap((file) => {
    const decls = declarations(readFileSync(resolve(learnerDir, file), 'utf8'));
    const bySelector = new Map<string, string[]>();
    for (const { selector, decl } of decls)
      if (own.test(selector))
        bySelector.set(selector, [...(bySelector.get(selector) ?? []), decl]);
    return [...bySelector].map(([selector, list]) => ({
      file,
      selector,
      list,
    }));
  });

  it('gives the exam room theme-aware surfaces, not a fixed white', () => {
    const room = rules.filter(({ selector }) =>
      /\.(ext|extr|uxb|tk)[-_ :.[]|\.ext\b/u.test(selector),
    );
    const fixed = room.filter(
      ({ selector, list }) =>
        !/::before|legend__dash/u.test(selector) &&
        list.some((d) => /^background(-color)?: .*var\(--white\)/u.test(d)),
    );
    expect(fixed.map(({ file, selector }) => `${file}: ${selector}`)).toEqual(
      [],
    );
  });

  it('puts the dark-ready primary text on every accent fill', () => {
    const bad = rules.filter(
      ({ list }) =>
        (list.includes('background: var(--lp-accent)') ||
          list.includes('background: var(--jade-700)')) &&
        list.some((d) => /^color: var\(--(white|text-on-brand)\)/u.test(d)),
    );
    expect(bad.map(({ file, selector }) => `${file}: ${selector}`)).toEqual([]);
  });
});

describe('UI-UP 2b2: mock exam and placement W-xx', () => {
  const files = [
    'learner.css',
    'learner-web.css',
    'learn/exam/exam-list.css',
    'learn/exam/history/exam-history.css',
    'learn/exam/attempts/[attemptId]/review/exam-review.css',
  ].map((file) => ({
    file,
    decls: declarations(readFileSync(resolve(learnerDir, file), 'utf8')),
  }));
  const all = files.flatMap(({ decls }) => decls);
  const area = /\.(ex[a-z]+-|ehs-|uxb-|pt-|prx-|prv-|obc-)/u;
  const split = (selector: string) =>
    selector
      .split(/,(?![^(]*\))/u)
      .map((one) => one.replace(/\s+/gu, ' ').trim());
  const top = (file: string, selector: string) =>
    (files.find((one) => one.file === file)?.decls ?? [])
      .filter(
        (d) => d.atRules.length === 0 && split(d.selector).includes(selector),
      )
      .map(({ decl }) => decl);

  it('W-04: every exam or placement focus rule that drops the outline has a forced-colors outline', () => {
    const forced = new Set(
      all
        .filter(
          ({ atRules, decl }) =>
            atRules.some((rule) => rule.includes('forced-colors: active')) &&
            decl === 'outline: 2px solid CanvasText',
        )
        .flatMap(({ selector }) => split(selector)),
    );
    const dropped = all
      .filter(
        ({ selector, decl, atRules }) =>
          decl === 'outline: none' &&
          !atRules.some((rule) => rule.includes('forced-colors')) &&
          /:focus/u.test(selector),
      )
      .flatMap(({ selector }) => split(selector))
      .filter((one) => area.test(one) && /:focus/u.test(one));
    expect(dropped.length).toBeGreaterThan(0);
    expect(dropped.filter((one) => !forced.has(one))).toEqual([]);
  });

  it('W-05: the exam list and history rings are the jade-700 focus ring (Q12)', () => {
    expect(
      all
        .filter(({ decl }) => decl.includes('rgb(73 196 108'))
        .map(({ selector }) => selector),
    ).toEqual([]);
    expect(
      top(
        'learn/exam/exam-list.css',
        '.learner-app .exl-sort__summary:focus-visible',
      ),
    ).toContain('box-shadow: var(--focus-ring)');
    for (const one of ['.ehs-card', '.ehs-link', '.ehs-tablewrap'])
      expect(
        top(
          'learn/exam/history/exam-history.css',
          `.learner-app ${one}:focus-visible`,
        ),
      ).toContain('box-shadow: var(--focus-ring)');
  });

  it('W-07: exam-take error text is cinnabar-700 (5,18:1, Q79)', () => {
    // L-Z: the light side stays #c2410c; dark as --action-danger.
    expect(tokens['--cinnabar-700']).toBe('light-dark(#c2410c, #ff9a82)');
    expect(ruleDecls('.learner-app .ext-error')).toContain(
      'color: var(--cinnabar-700)',
    );
  });

  it('L-P9: exam list and history use --lp-* names, and move only when motion is allowed', () => {
    const own = files.filter(({ file }) =>
      [
        'learn/exam/exam-list.css',
        'learn/exam/history/exam-history.css',
      ].includes(file),
    );
    const old = /var\(--(cream|sand|jade|stone|slate|ink)-\d+\)/u;
    expect(
      own.flatMap(({ file, decls }) =>
        decls
          .filter(({ decl }) => old.test(decl))
          .map(({ decl }) => `${file}: ${decl}`),
      ),
    ).toEqual([]);
    const lift = all.filter(
      ({ selector, decl }) =>
        selector.includes('.exl-item:hover') && decl.startsWith('transform'),
    );
    expect(lift.length).toBe(1);
    expect(lift[0]?.atRules.join(' ')).toContain(
      'prefers-reduced-motion: no-preference',
    );
  });

  it('L-P10: exam intro and result rules use --lp-* names', () => {
    const old =
      /var\(--(cream|sand|jade|stone|slate|ink|navy)-\d+\)|var\(--paper\)/u;
    expect(
      all
        .filter(
          ({ selector, decl }) => /\.ex[ir]-/u.test(selector) && old.test(decl),
        )
        .map(({ selector, decl }) => `${selector}: ${decl}`),
    ).toEqual([]);
  });

  it('L-P11: the exam room uses --lp-* names and the shared dialog scrim', () => {
    const old =
      /var\(--(cream|sand|jade|stone|slate|ink|navy)-(?!7\d\d\b)\d+\)|var\(--paper\)|var\(--ink-700\)/u;
    const room = all.filter(({ selector }) =>
      /\.ext\b|\.ext-|\.extr-/u.test(selector),
    );
    expect(room.length).toBeGreaterThan(50);
    expect(
      room
        .filter(({ decl }) => old.test(decl))
        .map(({ selector, decl }) => `${selector}: ${decl}`),
    ).toEqual([]);
    expect(
      room.filter(({ selector }) => selector.includes('::backdrop')),
    ).toEqual([]);
  });

  it('L-P12: the exam review uses --lp-* names and card surfaces', () => {
    const review =
      files.find(({ file }) => file.includes('review/exam-review.css'))
        ?.decls ?? [];
    const old =
      /var\(--(cream|sand|jade|stone|slate|ink|navy)-\d+\)|var\(--paper\)/u;
    expect(
      review.filter(({ decl }) => old.test(decl)).map(({ decl }) => decl),
    ).toEqual([]);
    expect(
      review.filter(({ decl }) => decl === 'background: var(--white)'),
    ).toEqual([]);
  });

  it('W-21: the exam list chips and the sort pill have a 44px touch target', () => {
    const list = 'learn/exam/exam-list.css';
    const px = (decl: string) => {
      const value = decl.split(':')[1]?.trim() ?? '';
      return value.endsWith('rem') ? parseFloat(value) * 16 : parseFloat(value);
    };
    for (const selector of [
      '.learner-app .exl-chip',
      ".learner-app .exl-chip[aria-current='true']",
      '.learner-app .exl-chips--skills .exl-chip',
    ]) {
      const heights = top(list, selector).filter((d) =>
        d.startsWith('min-height'),
      );
      expect(heights, selector).toHaveLength(1);
      expect(px(heights[0] ?? ''), selector).toBeGreaterThanOrEqual(44);
    }
    // The 25px pill keeps its drawing; its ::after is the 44px hit area.
    expect(top(list, '.learner-app .exl-sort__summary')).toContain(
      'position: relative',
    );
    expect(top(list, '.learner-app .exl-sort__summary::after')).toEqual(
      expect.arrayContaining([
        "content: ''",
        'position: absolute',
        'height: 44px',
      ]),
    );
  });

  it('Q435: exam and placement kickers are sentence case at 500–600', () => {
    expect(
      all
        .filter(
          ({ selector, decl }) =>
            area.test(selector) && decl === 'text-transform: uppercase',
        )
        .map(({ selector }) => selector),
    ).toEqual([]);
    for (const selector of [
      '.learner-app .pt-kicker',
      '.learner-app .prx-kicker',
      '.learner-app .obc-picked__label',
    ]) {
      const decls = ruleDecls(selector);
      expect(decls, selector).toContain('font-weight: 600');
      expect(
        decls.filter((d) => d.startsWith('letter-spacing')),
        selector,
      ).toEqual([]);
    }
  });
});

describe('UI-UP 2b2: assistant and courses W-xx', () => {
  const files = [
    'learn/assistant/assistant.css',
    'learn/courses/courses.css',
  ].map((file) => ({
    file,
    decls: declarations(readFileSync(resolve(learnerDir, file), 'utf8')),
  }));
  const all = files.flatMap(({ decls }) => decls);
  const split = (selector: string) =>
    selector
      .split(/,(?![^(]*\))/u)
      .map((one) => one.replace(/\s+/gu, ' ').trim());
  const top = (selector: string) =>
    all
      .filter(
        (d) => d.atRules.length === 0 && split(d.selector).includes(selector),
      )
      .map(({ decl }) => decl);
  const forced = (selector: string) =>
    all
      .filter(
        (d) =>
          d.atRules.some((rule) => rule.includes('forced-colors: active')) &&
          split(d.selector).includes(selector),
      )
      .map(({ decl }) => decl);

  it('W-04: every assistant or course focus rule that drops the outline has a forced-colors outline', () => {
    const dropped = all
      .filter(
        ({ selector, decl, atRules }) =>
          decl === 'outline: none' &&
          !atRules.some((rule) => rule.includes('forced-colors')) &&
          /:focus/u.test(selector),
      )
      .flatMap(({ selector }) => split(selector));
    expect(dropped.length).toBeGreaterThan(0);
    for (const one of dropped)
      expect(forced(one), one).toContain('outline: 2px solid CanvasText');
  });

  it('W-05: the focus rings are the jade-700 token (Q12)', () => {
    const rings = all.filter(
      ({ selector, decl, atRules }) =>
        /:focus/u.test(selector) &&
        decl.startsWith('box-shadow') &&
        atRules.length === 0,
    );
    expect(rings.length).toBeGreaterThan(0);
    for (const { selector, decl } of rings)
      expect(decl, selector).toMatch(/^box-shadow: var\(--focus-ring\)$/u);
  });

  it('W-06: the pressed rating reads jade-800 on jade-50 (4,5:1 or more: L-F1)', () => {
    expect(tokens['--jade-800']).toBe('var(--lp-accent)');
    const pressed = top(".learner-app .ast-rate__btn[aria-pressed='true']");
    // L-P14: the same colours, named by their --lp-* tokens.
    expect(pressed).toContain('color: var(--lp-accent)');
    expect(pressed).toContain('background: var(--lp-band)');
  });

  it('W-29: the chat log draws an inset ring the panel does not clip', () => {
    expect(top('.learner-app .ast-panel')).toContain('overflow: hidden');
    // An outline paints above the scrolled bubbles; an inset shadow would not.
    expect(top('.learner-app .ast-log:focus-visible')).toEqual([
      'outline: 3px solid var(--lp-icon)',
      'outline-offset: -3px',
    ]);
    expect(forced('.learner-app .ast-log:focus-visible')).toEqual(
      expect.arrayContaining([
        'outline: 2px solid CanvasText',
        'outline-offset: -3px',
      ]),
    );
  });

  it('Q437: "Sao chép" sits with the rating buttons and keeps a 44px target', () => {
    expect(top('.learner-app .ast-tools')).toEqual(
      expect.arrayContaining(['display: flex', 'flex-wrap: wrap']),
    );
    expect(top('.learner-app .ast-rate__btn')).toContain('min-height: 2.75rem');
  });

  it('Q435: assistant and course kickers are sentence case at 500–600', () => {
    expect(
      all
        .filter(({ decl }) => decl === 'text-transform: uppercase')
        .map(({ selector }) => selector),
    ).toEqual([]);
    for (const selector of [
      '.learner-app .ast-group__label',
      '.learner-app .ast-src__title',
      '.learner-app .crs-home__tag',
    ]) {
      const decls = top(selector);
      expect(decls, selector).toContain('font-weight: 600');
      expect(
        decls.filter((d) => d.startsWith('letter-spacing')),
        selector,
      ).toEqual([]);
    }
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

  it('UI-UP 2b2: the typing dots and the unit chevron move only here', () => {
    const typing = decls.filter(({ selector }) =>
      selector.replace(/\s+/gu, ' ').startsWith('.learner-app .ast-typing i'),
    );
    expect(typing.map(({ decl }) => decl)).toEqual(
      expect.arrayContaining([expect.stringMatching(/^animation: ast-dots /u)]),
    );
    const chevron = decls.filter(
      ({ selector, decl }) =>
        selector === '.learner-app .crs-unit__chev' &&
        decl.startsWith('transition'),
    );
    expect(chevron.map(({ decl }) => decl)).toEqual([
      'transition: transform var(--dur-fast)',
    ]);
    for (const { atRules } of [...typing, ...chevron])
      expect(atRules).toEqual([
        '@media (prefers-reduced-motion: no-preference)',
      ]);
  });

  it('L-F2b2: buttons, fields and switches move only when motion is allowed', () => {
    const moving = decls.filter(
      ({ selector, decl }) =>
        /\.(btn|icon-btn|input|switch)\b/u.test(selector) &&
        /^(transition|transform)/u.test(decl),
    );
    expect(moving.length).toBeGreaterThanOrEqual(6);
    for (const { selector, atRules } of moving)
      expect(atRules[0], selector).toBe(
        '@media (prefers-reduced-motion: no-preference)',
      );
    const lift = moving.find(
      ({ decl }) => decl === 'transform: translateY(-1px)',
    );
    expect(lift?.atRules).toContain(
      '@media (hover: hover) and (pointer: fine)',
    );
    // Nothing outside this sheet moves them.
    expect(
      allLearnerCss
        .filter(({ file }) => file !== 'learner-motion.css')
        .flatMap(({ file, source }) =>
          declarations(source)
            .filter(
              ({ selector, decl }) =>
                /\.learner-app \.(btn|icon-btn|input|switch span)(::before)?$/u.test(
                  selector.trim(),
                ) && decl.startsWith('transition'),
            )
            .map(({ selector }) => `${file}: ${selector}`),
        ),
    ).toEqual([]);
  });

  it('L-F2b2: one danger button, from the token', () => {
    expect(ruleDecls('.learner-app .btn--danger')).toContain(
      'background: var(--action-danger)',
    );
    const local = allLearnerCss.flatMap(({ file, source }) =>
      declarations(source)
        .filter(
          ({ selector, decl }) =>
            /danger/u.test(selector) &&
            /^background(-color)?:/u.test(decl) &&
            !/var\(--(action-danger|ob-danger|au-danger|feedback|red|state)/u.test(
              decl,
            ),
        )
        .map(({ selector, decl }) => `${file}: ${selector} ${decl}`),
    );
    expect(local).toEqual([]);
  });

  it('moves only transform and opacity', () => {
    const inKeyframes = decls.filter(({ atRules }) =>
      atRules.some((rule) => rule.startsWith('@keyframes')),
    );
    expect(inKeyframes.length).toBeGreaterThan(0);
    for (const { decl } of inKeyframes)
      // Q554: the /learn goal ring grows through its registered --gauge.
      expect(decl.split(':')[0]).toMatch(/^(transform|opacity|--gauge)$/u);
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
      '.learner-app .toast',
      '.learner-app :is(.state, .lesson-nf__body, .consent-banner)',
      '.learner-app .mo-feedback-icon',
      '.learner-app .done-medal:has(+ .done-burst)',
      '.learner-app .done-burst > i',
      '.learner-app .lu-done .done-stat__score',
    ])
      expect(animationOf(selector), selector).toMatch(/ backwards$/u);
  });

  it('Q431: the card turns over in 300ms, only when motion is not reduced', () => {
    const turn = decls.filter(
      ({ selector, decl }) =>
        selector === '.learner-app .fc-turn' && decl.startsWith('transition'),
    );
    expect(turn).toHaveLength(1);
    expect(turn[0]?.atRules).toEqual([
      '@media (prefers-reduced-motion: no-preference)',
    ]);
    const [, property, duration] =
      /^transition: (\S+) (\S+) /u.exec(turn[0]?.decl ?? '') ?? [];
    expect(property).toBe('transform');
    expect(ms(duration ?? '')).toBe(300);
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

describe('UI-UP 2b3: Hồ sơ W-xx', () => {
  const decls = [css, webCss].flatMap((source) => declarations(source));
  const flat = (selector: string) => selector.replace(/\s+/gu, ' ');
  const of = (selector: string, media?: string) =>
    decls
      .filter(
        (d) =>
          flat(d.selector) === selector &&
          (media
            ? d.atRules.some((rule) => rule.includes(media))
            : d.atRules.length === 0),
      )
      .map(({ decl }) => decl);

  it('W-13, P-04: no 700 or uppercase on Hồ sơ headings and the consent kicker (Q435)', () => {
    const legal = allLearnerCss.find(
      ({ file }) => file === 'learner-web-legal.css',
    );
    expect(
      declarations(legal?.source ?? '')
        .filter(({ decl }) =>
          /^(font-weight: 700|text-transform: uppercase|letter-spacing)/u.test(
            decl,
          ),
        )
        .map(({ selector }) => selector),
    ).toEqual([]);
  });

  it('P-06: the placeholder of every input reaches 4,5:1', () => {
    expect(ruleDecls('.learner-app .input::placeholder')).toEqual([
      'color: var(--text-muted)',
    ]);
  });

  it('W-34: the name card spans the row of the cards below it', () => {
    expect(of('.learner-app .profile::before', 'min-width: 1024px')).toContain(
      'grid-column: 1 / -1',
    );
  });

  it('W-22: the top bar and the tab bar do not cover what Hồ sơ scrolls to', () => {
    const profile = 'html:has(.learner-app .profile)';
    expect(of(profile, 'min-width: 1024px')[0]).toMatch(/^scroll-padding-top/u);
    expect(of(profile, 'max-width: 1023px')[0]).toMatch(
      /^scroll-padding-bottom/u,
    );
  });

  it('W-04: a switch keeps its track, knob and state when forced colors drop the fills', () => {
    const forced = 'forced-colors: active';
    expect(of('.learner-app .switch span', forced)).toEqual([
      'border: 1px solid ButtonText',
    ]);
    expect(of('.learner-app .switch span::before', forced)).toEqual([
      'top: 2px',
      'left: 2px',
      'forced-color-adjust: none',
      'background: ButtonText',
    ]);
    expect(of('.learner-app .switch input:checked + span', forced)).toEqual([
      'forced-color-adjust: none',
      'background: Highlight',
      // The kept author ring would double the CanvasText outline.
      'box-shadow: none',
    ]);
    expect(
      of('.learner-app .switch input:checked + span::before', forced),
    ).toEqual(['background: HighlightText']);
  });
});

describe('Kết quả thi (M3.6 Pha 2c)', () => {
  const of = (selector: string) =>
    declarations(css)
      .filter((rule) =>
        rule.selector
          .split(',')
          .some((one) => one.trim() === `.learner-app ${selector}`),
      )
      .map(({ decl }) => decl);
  const text = [
    'margin: 0',
    'font-size: var(--fs-sm)',
    'line-height: 1.5',
    'color: var(--text-body)',
    'overflow-wrap: break-word',
  ];

  it('the note lines keep one style; "Mở sổ lỗi" does not share its rule with them', () => {
    expect(of('.exr-text')).toEqual(text);
    expect(of('.exr-fine')).toEqual(text);
    expect(of('.exr-mistakes')).toContain('min-height: 44px');
    // The weak card is as tall as the skills card: its rows stay at the top.
    expect(of('.exr-card--weak')).toContain('align-content: start');
    expect(of('.exr-mistakes')).toContain('justify-self: start');
    // Below 1024px the card has no gap: the hint keeps off the last weak area.
    expect(of('.exr-card--weak .exr-fine')).toContain('margin-top: 8px');
  });
});
