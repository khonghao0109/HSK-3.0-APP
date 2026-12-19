import Link from 'next/link';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';

import {
  LandingShell,
  LandingThemeButton,
} from '@/features/learner-landing/landing-shell';
import {
  LANDING_THEME_COOKIE,
  parseLandingTheme,
  type LandingTheme,
} from '@/features/learner-landing/landing-theme';
import { LearnerBrand } from '@/features/learner-shell/learner-brand';

import { LearnerAuthValue } from './learner-web-auth-chrome';

import '@/app/(learner)/learner-landing.css';
import '@/app/(learner)/learner-auth.css';

/** Theme chosen on `/` or here, so the first paint already has it. */
export async function serverAuthTheme(): Promise<LandingTheme | null> {
  return parseLandingTheme((await cookies()).get(LANDING_THEME_COOKIE)?.value);
}

/**
 * Frame of the five sign-in pages (Q546): nav, form card, and from 1024px the
 * particles of `/` beside it. Theme, pause button, hero and cursor are those of
 * `/`: `LandingShell` starts them on the `.lp2-*` elements below.
 */
export function LearnerAuthFrame({
  theme,
  art,
  children,
}: {
  theme: LandingTheme | null;
  /** Words under the particles: the course, or the safety of the account. */
  art: 'path' | 'safe';
  children: ReactNode;
}) {
  return (
    <LandingShell className="au" initialTheme={theme}>
      <header className="lp2-nav">
        <div className="lp2-nav__bar">
          <LearnerBrand href="/" />
          <Link className="au-home" href="/">
            <svg className="icon" aria-hidden="true">
              <use href="#i-home" />
            </svg>
            <span>Về trang chủ</span>
          </Link>
          <LandingThemeButton />
        </div>
      </header>
      <main className="auth">
        <div className="au-card">{children}</div>
        <aside className="au-art lp2-hero">
          <div className="lp2-hero__pin">
            {/* No text: landing-hero.ts takes the middle colour from it. */}
            <span className="lp2-tag" hidden />
            <p className="lp2-stage__hanzi" lang="zh-Hans" aria-hidden="true">
              <span>汉</span>
              <span>路</span>
            </p>
            {art === 'path' ? (
              <LearnerAuthValue />
            ) : (
              <>
                <h2>Tài khoản của bạn được bảo vệ</h2>
                <p>
                  Liên kết trong email chỉ dùng được một lần và có thời hạn.
                  Tiến độ học của bạn luôn được giữ nguyên.
                </p>
              </>
            )}
          </div>
        </aside>
      </main>
    </LandingShell>
  );
}
