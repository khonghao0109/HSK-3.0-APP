import { cookies } from 'next/headers';

import {
  LANDING_THEME_COOKIE,
  parseLandingTheme,
  type LandingTheme,
} from './landing-theme';

/** Theme chosen on any `LandingShell` page, so the first paint already has it. */
export async function serverLandingTheme(): Promise<LandingTheme | null> {
  return parseLandingTheme((await cookies()).get(LANDING_THEME_COOKIE)?.value);
}
