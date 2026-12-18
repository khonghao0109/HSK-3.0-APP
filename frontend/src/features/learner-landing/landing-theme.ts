/** Theme of the landing page only (Q540). Zod-free: server and client import it. */
export type LandingTheme = 'light' | 'dark';

export const LANDING_THEME_COOKIE = 'hanlo_theme';

export function parseLandingTheme(
  value: string | undefined,
): LandingTheme | null {
  return value === 'light' || value === 'dark' ? value : null;
}

export function readLandingTheme(): LandingTheme | null {
  const pair = document.cookie
    .split('; ')
    .find((item) => item.startsWith(`${LANDING_THEME_COOKIE}=`));
  return parseLandingTheme(pair?.slice(LANDING_THEME_COOKIE.length + 1));
}

export function saveLandingTheme(theme: LandingTheme): void {
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${LANDING_THEME_COOKIE}=${theme}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}
