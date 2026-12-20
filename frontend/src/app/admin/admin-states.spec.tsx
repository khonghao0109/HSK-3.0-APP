import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fireEvent, render, screen } from '@testing-library/react';
import { notFound } from 'next/navigation';
import { describe, expect, it, vi } from 'vitest';

import MissingAdminPage from './[...missing]/page';
import AdminError from './error';
import AdminNotFound from './not-found';

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

const css = readdirSync(__dirname)
  .filter((file) => file.endsWith('.css'))
  .map((file) => ({ file, text: readFileSync(join(__dirname, file), 'utf8') }));

/** Values of the colour tokens, following aliases down to the hex. */
const text = (name: string) =>
  css.find(({ file }) => file === name)?.text ?? '';
const admin = text('admin.css');
const tokens = admin + text('admin-dashboard.css');
const value = (name: string): string => {
  const raw =
    new RegExp(`^\\s*${name}: ([^;]+);`, 'mu').exec(tokens)?.[1] ?? '';
  const alias = /^var\((--[\w-]+)\)$/u.exec(raw)?.[1];
  return alias ? value(alias) : raw;
};
const luminance = (hex: string) => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (one: string, two: string) => {
  const [dark = 0, light = 0] = [luminance(one), luminance(two)].sort(
    (x, y) => x - y,
  );
  return (light + 0.05) / (dark + 0.05);
};

describe('admin states (UI-UP 3a, A-03, Q436, Q438)', () => {
  it('the shared boundary re-fetches with retry() and shows the Q436 sentence', () => {
    const retry = vi.fn();
    render(<AdminError error={new Error('boom')} retry={retry} />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Không tải được nội dung. Vui lòng thử lại.',
    );
    expect(document.body).not.toHaveTextContent('boom');
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('a server error shows its digest as the code', () => {
    render(
      <AdminError
        error={Object.assign(new Error('boom'), { digest: '2b91e0' })}
        retry={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Máy chủ đang gặp sự cố. Vui lòng thử lại sau ít phút.',
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Mã lỗi: 2b91e0');
  });

  it('every admin boundary uses retry(): reset() re-renders without fetching again', () => {
    const boundaries = readdirSync(__dirname, {
      recursive: true,
      encoding: 'utf8',
    }).filter((file) => file.endsWith('error.tsx'));
    expect(boundaries.length).toBeGreaterThan(10);
    for (const file of boundaries)
      expect(readFileSync(join(__dirname, file), 'utf8'), file).not.toMatch(
        /\breset\b/u,
      );
  });

  it('every admin section has a loading skeleton', () => {
    const sections = readdirSync(__dirname, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name !== '[...missing]')
      .map((entry) => entry.name);
    expect(
      sections.filter(
        (name) => !existsSync(join(__dirname, name, 'loading.tsx')),
      ),
    ).toEqual([]);
  });

  it('an unknown /admin URL calls notFound() and stays in the admin console', () => {
    expect(() => MissingAdminPage()).toThrow('NEXT_NOT_FOUND');
    expect(notFound).toHaveBeenCalledOnce();
    render(<AdminNotFound />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Không tìm thấy trang' }),
    ).toBeVisible();
    expect(
      screen.getByText('Trang bạn mở không tồn tại hoặc đã bị gỡ.'),
    ).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'Về trang Tổng quan' }),
    ).toHaveAttribute('href', '/admin');
  });
});

describe('admin CSS (UI-UP 3a, A-01, A-04 to A-06)', () => {
  const found = (pattern: RegExp) =>
    css.flatMap(({ file, text }) =>
      text
        .split('\n')
        .filter((line) => pattern.test(line))
        .map((line) => `${file}: ${line.trim()}`),
    );

  it('A-01: no focus rule removes the outline (forced colors drop box-shadow)', () => {
    expect(found(/outline:\s*(none|0)\b/u)).toEqual([]);
    // --adm-focus-ring is a box-shadow value: as an outline it is invalid.
    expect(found(/outline:.*--adm-focus-ring/u)).toEqual([]);
  });

  it('A-04: shadows and pills come from tokens, and every token exists', () => {
    expect(found(/^\s*box-shadow:.*rgb\(/u)).toEqual([]);
    expect(found(/border-radius:\s*999px/u)).toEqual([]);
    const all = css.map(({ text }) => text).join('\n');
    const defined = new Set(
      all.match(/^\s*--adm-[\w-]+(?=:)/gmu)?.map((t) => t.trim()),
    );
    const used = new Set(
      [...all.matchAll(/var\((--adm-[\w-]+)/gu)].map((m) => m[1] ?? ''),
    );
    expect([...used].filter((name) => !defined.has(name))).toEqual([]);
  });

  it('A-04: text and surfaces use the semantic layer, not the primitives', () => {
    expect(
      found(/^\s*color: var\(--adm-(navy-900|slate-500|slate-700)\)/u),
    ).toEqual([]);
    expect(found(/^\s*border[\w-]*:.*--adm-slate-200/u)).toEqual([]);
  });

  it('Q550: the palette is the light side of the learner --lp-* tokens', () => {
    const admin = css.find(({ file }) => file === 'admin.css')?.text ?? '';
    const learner = readFileSync(
      join(__dirname, '../(learner)/learner-shell.css'),
      'utf8',
    );
    const light = [
      ...learner.matchAll(
        /^\s*--lp-([\w-]+): light-dark\(\s*(#\w+|rgb\([^)]*\))/gmu,
      ),
    ].map(([, name, value]) => `--adm-${name}: ${value};`);
    expect(light.length).toBeGreaterThan(10);
    expect(light.filter((line) => !admin.includes(line))).toEqual([]);
  });

  it('A-05: nothing is heavier than 600', () => {
    expect(found(/font-weight:\s*(7|8|9)00|font-weight:\s*bold/u)).toEqual([]);
  });

  it('A-06: the skeleton moves with transform, only when motion is allowed', () => {
    const all = css.map(({ text }) => text).join('\n');
    expect(all).not.toMatch(/background-position: -200%/u);
    expect(all).toMatch(
      /prefers-reduced-motion: no-preference\) \{\s*\.admin-app \.adm-skeleton::after \{\s*animation: adm-shimmer/u,
    );
  });

  it('A-F2b: the text of a solid button stays AA at rest and on hover', () => {
    // Only the declarations between this rule's own braces.
    const declared = (selector: string, property: string) => {
      const block = admin.split(`\n.admin-app ${selector} {`)[1]?.split('}')[0];
      expect(block, selector).toBeDefined();
      const raw = new RegExp(`^\\s*${property}: ([^;]+);`, 'mu').exec(
        block ?? '',
      )?.[1];
      const token = /^var\((--adm-[\w-]+)\)$/u.exec(raw ?? '')?.[1];
      return token ? value(token) : raw;
    };
    for (const rest of ['.adm-btn--primary', '.adm-btn--danger'])
      for (const selector of [rest, `${rest}:hover`]) {
        const background = declared(selector, 'background') ?? '';
        // Hover keeps the resting colour unless it sets its own.
        const color =
          declared(selector, 'color') ?? declared(rest, 'color') ?? '';
        for (const hex of [background, color])
          expect(hex, selector).toMatch(/^#[0-9a-f]{6}$/u);
        expect(contrast(color, background), selector).toBeGreaterThan(4.5);
      }
  });

  it('Q553: score chart keeps mint for 70 up, warning colours below, all ≥ 3:1', () => {
    const score = [1, 2, 3, 4, 5].map((n) => value(`--dash-score-${n}`));
    expect(score.slice(0, 3)).toEqual(
      ['--adm-accent-strong', '--adm-accent', '--adm-mint'].map(value),
    );
    for (const hex of score)
      expect(contrast(hex, value('--adm-card')), hex).toBeGreaterThanOrEqual(3);
    const [amber = '', red = ''] = score.slice(3);
    const channels = (hex: string) =>
      [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
    const [ar = 0, ag = 0, ab = 0] = channels(amber);
    const [rr = 0, rg = 0, rb = 0] = channels(red);
    expect(ar > ag && ag > 2 * ab, 'amber').toBe(true);
    expect(rr > 3 * rg && rr > 3 * rb, 'red').toBe(true);
  });

  it('A-F2b: every admin dialog is .adm-dialog, and only admin.css styles its frame', () => {
    expect(
      css
        .filter(({ text }) => text.includes('::backdrop'))
        .map(({ file }) => file),
    ).toEqual(['admin.css']);
    const features = join(__dirname, '../../features');
    const dialogs = readdirSync(features, {
      recursive: true,
      encoding: 'utf8',
    })
      .filter(
        (file) =>
          file.endsWith('.tsx') &&
          !file.endsWith('.spec.tsx') &&
          !/^(learner-|privacy)/u.test(file),
      )
      .map((file) => ({
        file,
        text: readFileSync(join(features, file), 'utf8'),
      }))
      .filter(({ text }) => /<(dialog|DialogShell)\b/u.test(text));
    expect(dialogs.length).toBeGreaterThan(8);
    for (const { file, text } of dialogs) {
      const tags = text.match(/<(?:dialog|DialogShell)\b/gu) ?? [];
      // The <dialog> inside DialogShell only passes its caller's class on.
      const shells =
        text.match(/<dialog\b[^>]*?\bclassName=\{className\}/gu) ?? [];
      expect(shells, file).toHaveLength(
        text.includes('function DialogShell(') ? 1 : 0,
      );
      const classes =
        text.match(
          /<(?:dialog|DialogShell)\b[^<]*?\bclassName="adm-dialog(?: adm-dialog--wide)?"/gu,
        ) ?? [];
      expect(classes, file).toHaveLength(tags.length - shells.length);
      expect(text, file).not.toMatch(/(?:uo|qn|tst|level|mb|video)-dialog/u);
    }
  });
});
