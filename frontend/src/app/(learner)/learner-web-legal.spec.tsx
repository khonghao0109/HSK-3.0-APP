import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ProfileAi } from '@/features/learner-ai/profile-ai';
import { OptionalConsentSwitches } from '@/features/privacy/optional-consent-switches';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

const css = readFileSync(
  resolve(process.cwd(), 'src/app/(learner)/learner-web-legal.css'),
  'utf8',
);
const SELECTOR = '.privacy-switches + .privacy-switches';

// D0 (M7.4d2 B2): the "Giảng viên AI" row continues the consent list.
describe('Hồ sơ privacy rows', () => {
  it('draws the consent divider above the AI switch', () => {
    expect(css).toMatch(
      /\.learner-app \.privacy-switches \+ \.privacy-switches \{\s*margin-top: calc\(-1 \* var\(--sp-3\)\);\s*border-top: 1px solid var\(--border-default\);\s*\}/u,
    );
  });

  it('matches the real markup: the AI list follows the consent list', () => {
    const { container } = render(
      <section className="profile__privacy">
        <OptionalConsentSwitches
          initial={{ analytics: false, marketing: false, pronunciation: false }}
        />
        <ProfileAi tutorEnabled={false} />
      </section>,
    );
    const next = container.querySelectorAll(SELECTOR);
    expect(next).toHaveLength(1);
    expect(next[0]?.textContent).toContain('Giảng viên AI');
  });
});
