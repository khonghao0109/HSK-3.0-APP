import { generateKeyPairSync, sign, type JsonWebKey } from 'node:crypto';

import {
  IdTokenError,
  JwksCache,
  verifyGoogleIdToken,
} from './google-id-token';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = {
  ...publicKey.export({ format: 'jwk' }),
  kid: 'k1',
  alg: 'RS256',
};
const NOW = new Date('2026-12-11T12:00:00Z');
const nowS = Math.floor(NOW.getTime() / 1000);
const expected = { clientId: 'client-1', nonce: 'nonce-1', now: NOW };

function token(
  payload: Record<string, unknown>,
  header: Record<string, unknown> = { alg: 'RS256', kid: 'k1' },
  key = privateKey,
) {
  const enc = (v: unknown) =>
    Buffer.from(JSON.stringify(v)).toString('base64url');
  const body = `${enc(header)}.${enc(payload)}`;
  return `${body}.${sign('RSA-SHA256', Buffer.from(body), key).toString('base64url')}`;
}
const claims = (extra: Record<string, unknown> = {}) => ({
  iss: 'https://accounts.google.com',
  aud: 'client-1',
  sub: '1234567890',
  email: 'learner@gmail.com',
  email_verified: true,
  nonce: 'nonce-1',
  iat: nowS - 10,
  exp: nowS + 600,
  ...extra,
});
const keyOf = (kid: string) => Promise.resolve(kid === 'k1' ? jwk : null);
const reason = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return 'accepted';
  } catch (error) {
    return error instanceof IdTokenError ? error.reason : String(error);
  }
};

describe('verifyGoogleIdToken (M2.1e)', () => {
  it('[G1] accepts a valid token and returns sub, email, email_verified and hd', async () => {
    await expect(
      verifyGoogleIdToken(
        token(claims({ hd: 'school.edu.vn' })),
        expected,
        keyOf,
      ),
    ).resolves.toEqual({
      sub: '1234567890',
      email: 'learner@gmail.com',
      emailVerified: true,
      hd: 'school.edu.vn',
    });
  });

  it('[G2] rejects a token signed by another key, alg none/HS256 and an unknown kid', async () => {
    expect(
      await reason(
        verifyGoogleIdToken(
          token(claims(), undefined, other.privateKey),
          expected,
          keyOf,
        ),
      ),
    ).toBe('signature');
    const unsigned = `${token(claims(), { alg: 'none', kid: 'k1' }).split('.').slice(0, 2).join('.')}.`;
    expect(await reason(verifyGoogleIdToken(unsigned, expected, keyOf))).toBe(
      'alg',
    );
    expect(
      await reason(
        verifyGoogleIdToken(
          token(claims(), { alg: 'HS256', kid: 'k1' }),
          expected,
          keyOf,
        ),
      ),
    ).toBe('alg');
    expect(
      await reason(
        verifyGoogleIdToken(
          token(claims(), { alg: 'RS256', kid: 'k9' }),
          expected,
          keyOf,
        ),
      ),
    ).toBe('kid');
  });

  it('[G3] rejects a wrong issuer, audience or nonce', async () => {
    expect(
      await reason(
        verifyGoogleIdToken(
          token(claims({ iss: 'https://evil.example' })),
          expected,
          keyOf,
        ),
      ),
    ).toBe('iss');
    expect(
      await reason(
        verifyGoogleIdToken(
          token(claims({ aud: 'client-2' })),
          expected,
          keyOf,
        ),
      ),
    ).toBe('aud');
    expect(
      await reason(
        verifyGoogleIdToken(
          token(claims({ nonce: 'nonce-2' })),
          expected,
          keyOf,
        ),
      ),
    ).toBe('nonce');
    expect(
      await reason(
        verifyGoogleIdToken(
          token(claims({ nonce: undefined })),
          expected,
          keyOf,
        ),
      ),
    ).toBe('nonce');
  });

  it('[G4] rejects an expired token or one issued in the future, with 60 s skew', async () => {
    expect(
      await reason(
        verifyGoogleIdToken(token(claims({ exp: nowS - 61 })), expected, keyOf),
      ),
    ).toBe('exp');
    expect(
      await reason(
        verifyGoogleIdToken(token(claims({ exp: nowS - 30 })), expected, keyOf),
      ),
    ).toBe('accepted');
    expect(
      await reason(
        verifyGoogleIdToken(
          token(claims({ iat: nowS + 120 })),
          expected,
          keyOf,
        ),
      ),
    ).toBe('iat');
  });

  it('[G6] a malformed provider key is a provider error, not a crash (final review)', async () => {
    const broken = () => Promise.resolve({ kty: 'RSA', kid: 'k1' });
    expect(
      await reason(verifyGoogleIdToken(token(claims()), expected, broken)),
    ).toBe('key');
  });

  it('[G5] treats a missing email_verified as not verified', async () => {
    const identity = await verifyGoogleIdToken(
      token(claims({ email_verified: undefined })),
      expected,
      keyOf,
    );
    expect(identity.emailVerified).toBe(false);
  });
});

describe('JwksCache (M2.1e)', () => {
  it('[J1] caches by max-age and refetches an unknown kid at most once a minute', async () => {
    let now = 0;
    const fetchJson = jest.fn(() =>
      Promise.resolve({ body: { keys: [jwk] }, maxAgeSeconds: 3600 }),
    );
    const cache = new JwksCache('https://jwks.test', fetchJson, () => now);
    expect(await cache.get('k1')).toEqual(jwk);
    expect(await cache.get('k1')).toEqual(jwk);
    expect(fetchJson).toHaveBeenCalledTimes(1);
    expect(await cache.get('forged')).toBeNull();
    expect(await cache.get('forged-2')).toBeNull();
    expect(fetchJson).toHaveBeenCalledTimes(1);
    now = 61_000;
    await cache.get('forged-3');
    expect(fetchJson).toHaveBeenCalledTimes(2);
    now = 3_700_000;
    await cache.get('k1');
    expect(fetchJson).toHaveBeenCalledTimes(3);
  });
});
