import Link from 'next/link';

import { LearnerBrand } from '@/features/learner-shell/learner-brand';

import { LandingThemeButton } from './landing-shell';
import {
  LANDING_NAV,
  LANDING_SIGN_IN_HREF,
  LANDING_SIGN_UP_HREF,
} from './learner-landing-content';

/**
 * Sticky nav of `/`; it shrinks to a capsule once the page has scrolled 24px
 * (`data-scrolled` from `LandingShell`). Below 860px the anchors and
 * "Đăng nhập" are hidden: the footer carries the same links at every width.
 */
export function LearnerLandingNav() {
  return (
    <header className="lp2-nav">
      <div className="lp2-nav__bar">
        <LearnerBrand href="/" />
        <nav aria-label="Trên trang này">
          {LANDING_NAV.map((item) => (
            <Link key={item.href} href={item.href}>
              {item.label}
            </Link>
          ))}
        </nav>
        <LandingThemeButton />
        <Link className="btn lp2-nav__in" href={LANDING_SIGN_IN_HREF}>
          Đăng nhập
        </Link>
        <Link className="btn btn--primary" href={LANDING_SIGN_UP_HREF}>
          Bắt đầu học
        </Link>
      </div>
      <span className="lp2-progress" aria-hidden="true" />
    </header>
  );
}
