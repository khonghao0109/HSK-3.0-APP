import Constants from 'expo-constants';

/**
 * API base URL from `EXPO_PUBLIC_API_BASE_URL` (the only build-time value the app
 * reads; it is public, never a secret). R19 (PLAN 5.1): release builds talk HTTPS
 * only; dev builds may use cleartext to a loopback, emulator or private-LAN host.
 */
const DEV_LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '10.0.2.2']);

function isPrivateLanIpv4(host: string): boolean {
  const parts = host.split('.').map(Number);
  if (
    parts.length !== 4 ||
    parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
  ) {
    return false;
  }
  const [a, b] = parts;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/**
 * May this bundle use cleartext to a local backend? The dev server (`__DEV__`), or an APK of the `development`
 * variant (M7.7d, Q410). Any other variant value, or none, is a release build: HTTPS only.
 */
export function allowsLocalHttp(dev: boolean, variant: unknown): boolean {
  return dev || variant === 'development';
}

/** Is this the `development` variant (Q410) that app.config.ts embedded in the build? Any other value is the release. */
export function isDevelopmentVariant(): boolean {
  return Constants.expoConfig?.extra?.appVariant === 'development';
}

export function resolveApiBaseUrl(raw: string | undefined, isDev: boolean): string {
  if (!raw) {
    throw new Error('EXPO_PUBLIC_API_BASE_URL is not set.');
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('EXPO_PUBLIC_API_BASE_URL is not a valid URL.');
  }
  if (url.username || url.password) {
    throw new Error('EXPO_PUBLIC_API_BASE_URL must not contain credentials.');
  }
  const base = raw.replace(/\/+$/, '');
  if (url.protocol === 'https:') return base;
  if (
    isDev &&
    url.protocol === 'http:' &&
    (DEV_LOOPBACK_HOSTS.has(url.hostname) || isPrivateLanIpv4(url.hostname))
  ) {
    return base;
  }
  throw new Error(
    isDev
      ? 'EXPO_PUBLIC_API_BASE_URL must be https, or http to localhost/emulator/private LAN in dev.'
      : 'EXPO_PUBLIC_API_BASE_URL must use https in a release build.',
  );
}

let cachedBaseUrl: string | null = null;

/** Throws on first use when the URL breaks R19, so a bad build fails at startup. */
export function getApiBaseUrl(): string {
  // Must stay a static, dotted env read so Expo inlines the public variable at build time.
  // The variant is the one app.config.ts embedded in this build (`extra.appVariant`), the same that set the manifest.
  // Source: https://docs.expo.dev/versions/latest/sdk/constants/ ("In a build, this is the config embedded at build time.")
  cachedBaseUrl ??= resolveApiBaseUrl(process.env.EXPO_PUBLIC_API_BASE_URL, allowsLocalHttp(__DEV__, Constants.expoConfig?.extra?.appVariant));
  return cachedBaseUrl;
}
