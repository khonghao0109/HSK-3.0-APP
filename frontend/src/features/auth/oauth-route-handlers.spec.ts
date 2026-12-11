import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';

import { BackendRequestError } from '@/lib/api/api-error';

import {
  handleOAuthCallback,
  handleOAuthStart,
  OAUTH_BINDING_COOKIE,
  type OAuthHandlerDependencies,
} from './oauth-route-handlers';

const nowSeconds = 2_000_000_000;
const ORIGIN = 'http://frontend.example.test';
const BINDING = 'b'.repeat(43);
const CODE = 'h'.repeat(43);

function jwt(role: 'admin' | 'user' = 'user'): string {
  return [
    Buffer.from(JSON.stringify({ alg: 'HS256' })).toString('base64url'),
    Buffer.from(
      JSON.stringify({ sub: 1, role, exp: nowSeconds + 600 }),
    ).toString('base64url'),
    'signature',
  ].join('.');
}

function deps(
  overrides: Partial<OAuthHandlerDependencies> = {},
): OAuthHandlerDependencies {
  return {
    appOrigin: ORIGIN,
    cookieName: 'hsk_learner_session',
    production: false,
    nowMs: () => nowSeconds * 1000,
    authorize: vi.fn().mockResolvedValue({
      authorizationUrl: 'https://accounts.example/auth?state=s',
      binding: BINDING,
    }),
    callback: vi.fn(),
    loadLegalDocuments: vi
      .fn()
      .mockResolvedValue([
        { type: 'terms', version: '1.0', sha256: 'a'.repeat(64) },
      ]),
    logout: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function start(body: unknown, origin: string | null = ORIGIN) {
  return new NextRequest(`${ORIGIN}/api/auth/oauth/google/start`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(origin ? { origin } : {}),
    },
    body: JSON.stringify(body),
  });
}

function callbackRequest(query: string, binding?: string) {
  return new NextRequest(`${ORIGIN}/api/auth/oauth/google/callback?${query}`, {
    headers: binding ? { cookie: `${OAUTH_BINDING_COOKIE}=${binding}` } : {},
  });
}

const session = (role: 'admin' | 'user' = 'user') => ({
  kind: 'web' as const,
  session: {
    user: { id: 1, email: 'l@example.com', role, name: null },
    accessToken: jwt(role),
    refreshToken: 'r'.repeat(43),
    refreshTokenExpiresAt: new Date((nowSeconds + 86_400) * 1000).toISOString(),
  },
});

describe('handleOAuthStart (M2.1e, review 5a)', () => {
  it('refuses a request without our Origin (no cross-site sign-up)', async () => {
    const d = deps();
    for (const origin of [null, 'https://evil.example']) {
      const res = await handleOAuthStart(
        start({ intent: 'signup' }, origin),
        'google',
        d,
      );
      expect(res.status).toBe(403);
    }
    expect(d.authorize).not.toHaveBeenCalled();
  });

  it('signs up with the legal documents in force and sets the binding cookie', async () => {
    const d = deps();
    const res = await handleOAuthStart(
      start({ intent: 'signup' }),
      'google',
      d,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      authorizationUrl: 'https://accounts.example/auth?state=s',
    });
    expect(d.authorize).toHaveBeenCalledWith('google', {
      intent: 'signup',
      client: 'web',
      acceptedDocuments: [
        { type: 'terms', version: '1.0', sha256: 'a'.repeat(64) },
      ],
    });
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toContain(`${OAUTH_BINDING_COOKIE}=${BINDING}`);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toContain('Path=/api/auth/oauth');
    expect(cookie).toContain('Max-Age=600');
    expect(res.headers.get('cache-control')).toContain('no-store');
  });

  it('signs in without documents; Apple and unknown providers are 404; backend 404 stays 404', async () => {
    const d = deps();
    await handleOAuthStart(start({ intent: 'signin' }), 'facebook', d);
    expect(d.authorize).toHaveBeenCalledWith('facebook', {
      intent: 'signin',
      client: 'web',
    });
    expect(d.loadLegalDocuments).not.toHaveBeenCalled();
    expect(
      (await handleOAuthStart(start({ intent: 'signin' }), 'apple', d)).status,
    ).toBe(404);
    const disabled = deps({
      authorize: vi
        .fn()
        .mockRejectedValue(
          new BackendRequestError({
            status: 404,
            kind: 'not_found',
            retryable: false,
            message: 'x',
            code: 'OAUTH_PROVIDER_DISABLED',
          }),
        ),
    });
    expect(
      (await handleOAuthStart(start({ intent: 'signin' }), 'google', disabled))
        .status,
    ).toBe(404);
    expect(
      (await handleOAuthStart(start({ intent: 'admin' }), 'google', d)).status,
    ).toBe(400);
  });
});

describe('handleOAuthCallback (M2.1e)', () => {
  it('web: sets the session cookies, clears the binding and goes to /learn', async () => {
    const d = deps({ callback: vi.fn().mockResolvedValue(session()) });
    const res = await handleOAuthCallback(
      callbackRequest('code=c1&state=s1', BINDING),
      'google',
      d,
    );
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe(`${ORIGIN}/learn`);
    expect(d.callback).toHaveBeenCalledWith('google', {
      code: 'c1',
      state: 's1',
      binding: BINDING,
    });
    const cookies = res.headers.getSetCookie().join('\n');
    expect(cookies).toContain('hsk_learner_session=');
    expect(cookies).toMatch(
      new RegExp(`${OAUTH_BINDING_COOKIE}=;.*Max-Age=0`, 'i'),
    );
  });

  it('sends a known backend code back to the right page, anything else as OAUTH_STATE_INVALID', async () => {
    const fail = (code?: string) =>
      deps({
        callback: vi
          .fn()
          .mockRejectedValue(
            new BackendRequestError({
              status: 409,
              kind: 'conflict',
              retryable: false,
              message: 'x',
              code,
            }),
          ),
      });
    const where = async (d: OAuthHandlerDependencies) =>
      (
        await handleOAuthCallback(
          callbackRequest('code=c&state=s', BINDING),
          'google',
          d,
        )
      ).headers.get('location');
    expect(await where(fail('OAUTH_ACCOUNT_NOT_FOUND'))).toBe(
      `${ORIGIN}/sign-in?oauth=OAUTH_ACCOUNT_NOT_FOUND`,
    );
    expect(await where(fail('OAUTH_EMAIL_REQUIRED'))).toBe(
      `${ORIGIN}/sign-up?oauth=OAUTH_EMAIL_REQUIRED`,
    );
    expect(await where(fail('<script>'))).toBe(
      `${ORIGIN}/sign-in?oauth=OAUTH_STATE_INVALID`,
    );
    expect(await where(fail(undefined))).toBe(
      `${ORIGIN}/sign-in?oauth=OAUTH_STATE_INVALID`,
    );
  });

  it('a provider error or a missing code never reaches the backend, and no URL from the request is followed', async () => {
    const d = deps();
    const denied = await handleOAuthCallback(
      callbackRequest(
        'error=access_denied&state=s&returnUrl=https://evil.example',
      ),
      'google',
      d,
    );
    expect(denied.headers.get('location')).toBe(
      `${ORIGIN}/sign-in?oauth=OAUTH_PROVIDER_DENIED`,
    );
    const missing = await handleOAuthCallback(
      callbackRequest('state=s'),
      'google',
      d,
    );
    expect(missing.headers.get('location')).toBe(
      `${ORIGIN}/sign-in?oauth=OAUTH_STATE_INVALID`,
    );
    expect(d.callback).not.toHaveBeenCalled();
  });

  it('an admin account gets no learner cookie and is logged out', async () => {
    const d = deps({ callback: vi.fn().mockResolvedValue(session('admin')) });
    const res = await handleOAuthCallback(
      callbackRequest('code=c&state=s', BINDING),
      'google',
      d,
    );
    expect(res.headers.get('location')).toBe(
      `${ORIGIN}/sign-in?oauth=OAUTH_ACCOUNT_NOT_ALLOWED`,
    );
    expect(res.headers.getSetCookie().join('\n')).not.toContain(
      'hsk_learner_session=e',
    );
    expect(d.logout).toHaveBeenCalledTimes(1);
  });

  it('mobile: a no-script page with one escaped link back to the app, never cached or referred', async () => {
    const d = deps({
      callback: vi.fn().mockResolvedValue({
        kind: 'mobile',
        returnUrl: 'hanlo://auth/oauth',
        handoffCode: CODE,
        maskedEmail: '<b>x***@gmail.com',
      }),
    });
    const res = await handleOAuthCallback(
      callbackRequest('code=c&state=s'),
      'google',
      d,
    );
    expect(d.callback).toHaveBeenCalledWith('google', {
      code: 'c',
      state: 's',
    });
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain(`href="hanlo://auth/oauth?code=${CODE}"`);
    expect(html).toContain('&#60;b&#62;x***@gmail.com');
    expect(html).not.toContain('<script');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    expect(res.headers.get('content-security-policy')).toContain(
      "default-src 'none'",
    );
  });
});
