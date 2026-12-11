import {
  createPublicKey,
  timingSafeEqual,
  verify,
  type JsonWebKey,
} from 'node:crypto';

/** Google `id_token` claims M2.1e uses (Q449). */
export type GoogleIdentity = {
  sub: string;
  email: string | null;
  emailVerified: boolean;
  hd: string | null;
};

export class IdTokenError extends Error {
  constructor(readonly reason: string) {
    super(`id_token rejected: ${reason}`);
    this.name = 'IdTokenError';
  }
}

const GOOGLE_ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];
const CLOCK_SKEW_SECONDS = 60;

type Jwk = JsonWebKey & { kid?: string; alg?: string; use?: string };

function decodePart(part: string): Record<string, unknown> {
  const value: unknown = JSON.parse(
    Buffer.from(part, 'base64url').toString('utf8'),
  );
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new IdTokenError('malformed');
  }
  return value as Record<string, unknown>;
}

function sameText(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Verifies a Google `id_token` (RS256 only) with keys from Google's JWKS and
 * checks `iss`, `aud`, `exp`/`iat` (60 s skew) and `nonce`. `getKey(kid)` comes
 * from {@link JwksCache}; no third-party JWT library (no new dependency).
 */
export async function verifyGoogleIdToken(
  idToken: string,
  expected: { clientId: string; nonce: string; now: Date },
  getKey: (kid: string) => Promise<Jwk | null>,
): Promise<GoogleIdentity> {
  const parts = idToken.split('.');
  if (parts.length !== 3) throw new IdTokenError('malformed');
  const [headerPart, payloadPart, signaturePart] = parts;
  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = decodePart(headerPart);
    payload = decodePart(payloadPart);
  } catch {
    throw new IdTokenError('malformed');
  }
  if (header.alg !== 'RS256') throw new IdTokenError('alg');
  if (typeof header.kid !== 'string' || header.kid.length === 0) {
    throw new IdTokenError('kid');
  }
  const jwk = await getKey(header.kid);
  if (!jwk || jwk.kty !== 'RSA') throw new IdTokenError('kid');
  let valid: boolean;
  try {
    const key = createPublicKey({ key: jwk, format: 'jwk' });
    valid = verify(
      'RSA-SHA256',
      Buffer.from(`${headerPart}.${payloadPart}`),
      key,
      Buffer.from(signaturePart, 'base64url'),
    );
  } catch {
    // A malformed provider key is a provider error, not a 500 (final review).
    throw new IdTokenError('key');
  }
  if (!valid) throw new IdTokenError('signature');

  if (
    typeof payload.iss !== 'string' ||
    !GOOGLE_ISSUERS.includes(payload.iss)
  ) {
    throw new IdTokenError('iss');
  }
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.some((aud) => aud === expected.clientId)) {
    throw new IdTokenError('aud');
  }
  const nowSeconds = Math.floor(expected.now.getTime() / 1000);
  if (
    typeof payload.exp !== 'number' ||
    payload.exp + CLOCK_SKEW_SECONDS < nowSeconds
  ) {
    throw new IdTokenError('exp');
  }
  if (
    typeof payload.iat === 'number' &&
    payload.iat - CLOCK_SKEW_SECONDS > nowSeconds
  ) {
    throw new IdTokenError('iat');
  }
  if (
    typeof payload.nonce !== 'string' ||
    !sameText(payload.nonce, expected.nonce)
  ) {
    throw new IdTokenError('nonce');
  }
  if (
    typeof payload.sub !== 'string' ||
    payload.sub.length === 0 ||
    payload.sub.length > 255
  ) {
    throw new IdTokenError('sub');
  }
  return {
    sub: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : null,
    emailVerified:
      payload.email_verified === true || payload.email_verified === 'true',
    hd:
      typeof payload.hd === 'string' && payload.hd.length > 0
        ? payload.hd
        : null,
  };
}

/**
 * Google JWKS cache: keys by `kid`, kept for the response's `max-age` (default
 * 1 h). An unknown `kid` refetches at most once per minute, so a forged `kid`
 * cannot make every request hit Google.
 */
export class JwksCache {
  private keys = new Map<string, Jwk>();
  private expiresAt = 0;
  private lastFetch = 0;

  constructor(
    private readonly url: string,
    private readonly fetchJson: (
      url: string,
    ) => Promise<{ body: unknown; maxAgeSeconds: number | null }>,
    private readonly clock: () => number = () => Date.now(),
  ) {}

  async get(kid: string): Promise<Jwk | null> {
    const now = this.clock();
    const stale = now >= this.expiresAt;
    if (stale || (!this.keys.has(kid) && now - this.lastFetch >= 60_000)) {
      await this.refresh(now);
    }
    return this.keys.get(kid) ?? null;
  }

  private async refresh(now: number) {
    this.lastFetch = now;
    const { body, maxAgeSeconds } = await this.fetchJson(this.url);
    const list = (body as { keys?: unknown })?.keys;
    if (!Array.isArray(list)) throw new IdTokenError('jwks');
    const keys = new Map<string, Jwk>();
    for (const item of list as Jwk[]) {
      if (item && typeof item.kid === 'string' && item.kty === 'RSA')
        keys.set(item.kid, item);
    }
    this.keys = keys;
    this.expiresAt = now + (maxAgeSeconds ?? 3600) * 1000;
  }
}
