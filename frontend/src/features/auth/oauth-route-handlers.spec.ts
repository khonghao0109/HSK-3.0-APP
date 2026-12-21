import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';

import { BackendRequestError } from '@/lib/api/api-error';

import { signInTarget } from '@/features/learner-auth/sign-in-next';

import {
  handleOAuthCallback,
  handleOAuthStart,
  OAUTH_BINDING_COOKIE,
  OAUTH_NEXT_COOKIE,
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

  it('signs up with exactly the legal documents the page showed and sets the binding cookie (F11)', async () => {
    const d = deps();
    const res = await handleOAuthStart(
      start({
        intent: 'signup',
        acceptedDocuments: [
          { type: 'terms', version: '1.0', sha256: 'a'.repeat(64) },
        ],
      }),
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

  it('refuses documents on a sign-in and malformed documents, without calling the backend (F11)', async () => {
    const d = deps();
    const doc = { type: 'terms', version: '1.0', sha256: 'a'.repeat(64) };
    for (const body of [
      { intent: 'signin', acceptedDocuments: [doc] },
      { intent: 'signup', acceptedDocuments: [{ ...doc, sha256: 'x' }] },
      { intent: 'signup', acceptedDocuments: [{ ...doc, type: 'cookies' }] },
      { intent: 'signup', acceptedDocuments: [{ ...doc, extra: 1 }] },
      { intent: 'signup', acceptedDocuments: [doc, doc, doc] },
      { intent: 'signup', acceptedDocuments: 'all' },
    ]) {
      expect((await handleOAuthStart(start(body), 'google', d)).status).toBe(
        400,
      );
    }
    expect(d.authorize).not.toHaveBeenCalled();
  });

  it('answers 409 with the legal code when the documents are no longer current (F11)', async () => {
    for (const code of ['LEGAL_DOCUMENT_MISMATCH', 'LEGAL_CONSENT_REQUIRED']) {
      const d = deps({
        authorize: vi.fn().mockRejectedValue(
          new BackendRequestError({
            status: 400,
            kind: 'validation',
            retryable: false,
            message: 'x',
            code,
          }),
        ),
      });
      const res = await handleOAuthStart(
        start({
          intent: 'signup',
          acceptedDocuments: [
            { type: 'terms', version: '0.9', sha256: 'a'.repeat(64) },
          ],
        }),
        'google',
        d,
      );
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({
        success: false,
        error: { code },
      });
    }
  });

  it('signs in without documents; Apple and unknown providers are 404; backend 404 stays 404', async () => {
    const d = deps();
    await handleOAuthStart(start({ intent: 'signin' }), 'facebook', d);
    expect(d.authorize).toHaveBeenCalledWith('facebook', {
      intent: 'signin',
      client: 'web',
    });
    expect(
      (await handleOAuthStart(start({ intent: 'signin' }), 'apple', d)).status,
    ).toBe(404);
    const disabled = deps({
      authorize: vi.fn().mockRejectedValue(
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

describe('a failed sign-in keeps the checked next (GĐ5-TAIL A1)', () => {
  function callbackWith(query: string, cookies: Record<string, string>) {
    return new NextRequest(
      `${ORIGIN}/api/auth/oauth/google/callback?${query}`,
      {
        headers: {
          cookie: Object.entries(cookies)
            .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
            .join('; '),
        },
      },
    );
  }

  it('cancelled at Google, then tried again from the error page, lands on the reminder section', async () => {
    // 1. Sign-in page /sign-in?next=/learn/profile&anchor=nhac-hoc starts Google.
    const d = deps({
      callback: vi.fn().mockResolvedValue({
        ...session(),
        returnUrl: '/learn/profile#nhac-hoc',
      }),
    });
    const started = await handleOAuthStart(
      start({ intent: 'signin', next: '/learn/profile#nhac-hoc' }),
      'google',
      d,
    );
    const nextCookie = started.cookies.get(OAUTH_NEXT_COOKIE);
    expect(nextCookie).toMatchObject({
      value: '/learn/profile#nhac-hoc',
      httpOnly: true,
      path: '/api/auth/oauth',
    });
    // 2. The learner cancels at Google.
    const cancelled = await handleOAuthCallback(
      callbackWith('error=access_denied', {
        [OAUTH_BINDING_COOKIE]: BINDING,
        [OAUTH_NEXT_COOKIE]: nextCookie!.value,
      }),
      'google',
      d,
    );
    const errorPage = new URL(cancelled.headers.get('location')!);
    expect(errorPage.pathname).toBe('/sign-in');
    expect(Object.fromEntries(errorPage.searchParams)).toEqual({
      oauth: 'OAUTH_PROVIDER_DENIED',
      next: '/learn/profile',
      anchor: 'nhac-hoc',
    });
    expect(cancelled.headers.getSetCookie().join('\n')).toMatch(
      new RegExp(`${OAUTH_NEXT_COOKIE}=;.*Max-Age=0`, 'i'),
    );
    // 3. The error page reads next/anchor like any sign-in page, tries again.
    const target = signInTarget(
      errorPage.searchParams.get('next'),
      errorPage.searchParams.get('anchor'),
    );
    expect(target).toBe('/learn/profile#nhac-hoc');
    await handleOAuthStart(
      start({ intent: 'signin', next: target }),
      'google',
      d,
    );
    const done = await handleOAuthCallback(
      callbackWith('code=c2&state=s2', { [OAUTH_BINDING_COOKIE]: BINDING }),
      'google',
      d,
    );
    expect(done.headers.get('location')).toBe(
      `${ORIGIN}/learn/profile#nhac-hoc`,
    );
  });

  it('keeps next on a backend error page too, /verify-email as next=verify-email', async () => {
    const d = deps({
      callback: vi.fn().mockRejectedValue(
        new BackendRequestError({
          status: 404,
          kind: 'not_found',
          retryable: false,
          message: 'x',
          code: 'OAUTH_ACCOUNT_NOT_FOUND',
          details: { client: 'web' },
        }),
      ),
    });
    const res = await handleOAuthCallback(
      callbackWith('code=c1&state=s1', {
        [OAUTH_BINDING_COOKIE]: BINDING,
        [OAUTH_NEXT_COOKIE]: '/verify-email',
      }),
      'google',
      d,
    );
    expect(res.headers.get('location')).toBe(
      `${ORIGIN}/sign-in?oauth=OAUTH_ACCOUNT_NOT_FOUND&next=verify-email`,
    );
  });

  it.each([
    '//evil.example',
    'https://evil.example/learn/profile',
    '/learn/profile#evil',
    '/%2F%2Fevil.example',
    '/\\evil.example',
    '/learn/profile?x=1',
    '/learn',
  ])(
    'drops a next cookie of %s: plain error page, no other parameter',
    async (value) => {
      const res = await handleOAuthCallback(
        callbackWith('error=access_denied', {
          [OAUTH_BINDING_COOKIE]: BINDING,
          [OAUTH_NEXT_COOKIE]: value,
        }),
        'google',
        deps(),
      );
      expect(res.headers.get('location')).toBe(
        `${ORIGIN}/sign-in?oauth=OAUTH_PROVIDER_DENIED`,
      );
    },
  );

  it('clears a next cookie left by an abandoned attempt when the new start has none (review)', async () => {
    const d = deps();
    const startFrom = (body: unknown) =>
      new NextRequest(`${ORIGIN}/api/auth/oauth/google/start`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: ORIGIN,
          cookie: `${OAUTH_NEXT_COOKIE}=${encodeURIComponent('/learn/profile#nhac-hoc')}`,
        },
        body: JSON.stringify(body),
      });
    for (const body of [
      { intent: 'signin' },
      { intent: 'signup', acceptedDocuments: [] },
    ]) {
      const res = await handleOAuthStart(startFrom(body), 'google', d);
      expect(res.cookies.get(OAUTH_NEXT_COOKIE)).toMatchObject({
        value: '',
        maxAge: 0,
        path: '/api/auth/oauth',
      });
    }
  });
});

describe('sign-in return path through the state (R7)', () => {
  it('forwards an allowlisted next as the backend returnUrl, refuses any other', async () => {
    const d = deps();
    await handleOAuthStart(
      start({ intent: 'signin', next: '/learn/profile#nhac-hoc' }),
      'google',
      d,
    );
    expect(d.authorize).toHaveBeenCalledWith('google', {
      intent: 'signin',
      client: 'web',
      returnUrl: '/learn/profile#nhac-hoc',
    });
    for (const next of [
      '//evil.example',
      'https://evil.example',
      '/%2F%2Fevil.example',
      '/\\evil.example',
      '\\\\evil.example',
      '/learn/profile#evil',
      '/learn',
    ]) {
      const res = await handleOAuthStart(
        start({ intent: 'signin', next }),
        'google',
        d,
      );
      expect(res.status).toBe(400);
    }
    expect(d.authorize).toHaveBeenCalledTimes(1);
  });

  it('lands on the allowlisted returnUrl the backend kept, /learn for anything else', async () => {
    for (const [returnUrl, location] of [
      ['/learn/profile#nhac-hoc', `${ORIGIN}/learn/profile#nhac-hoc`],
      ['/verify-email', `${ORIGIN}/verify-email`],
      ['//evil.example', `${ORIGIN}/learn`],
      ['https://evil.example/x', `${ORIGIN}/learn`],
      ['/\\evil.example', `${ORIGIN}/learn`],
    ] as const) {
      const d = deps({
        callback: vi.fn().mockResolvedValue({ ...session(), returnUrl }),
      });
      const res = await handleOAuthCallback(
        callbackRequest('code=c1&state=s1', BINDING),
        'google',
        d,
      );
      expect(res.status).toBe(303);
      expect(res.headers.get('location')).toBe(location);
    }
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
        callback: vi.fn().mockRejectedValue(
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
        BINDING,
      ),
      'google',
      d,
    );
    expect(denied.headers.get('location')).toBe(
      `${ORIGIN}/sign-in?oauth=OAUTH_PROVIDER_DENIED`,
    );
    const missing = await handleOAuthCallback(
      callbackRequest('state=s', BINDING),
      'google',
      d,
    );
    expect(missing.headers.get('location')).toBe(
      `${ORIGIN}/sign-in?oauth=OAUTH_STATE_INVALID`,
    );
    expect(d.callback).not.toHaveBeenCalled();
  });

  it('picks the error page from the client the backend read in the state, the cookie only when the state was unreadable (F10)', async () => {
    const failWith = (client?: 'web' | 'mobile') =>
      deps({
        callback: vi.fn().mockRejectedValue(
          new BackendRequestError({
            status: 404,
            kind: 'not_found',
            retryable: false,
            message: 'x',
            code: 'OAUTH_ACCOUNT_NOT_FOUND',
            ...(client ? { details: { client } } : {}),
          }),
        ),
      });
    // A stale web binding cookie in the browser of a mobile sign-in.
    const mobile = await handleOAuthCallback(
      callbackRequest('code=c&state=s', BINDING),
      'google',
      failWith('mobile'),
    );
    expect(mobile.status).toBe(200);
    expect(await mobile.text()).toContain(
      'href="hanlo://auth/oauth?error=OAUTH_ACCOUNT_NOT_FOUND"',
    );
    // A web state whose cookie is gone.
    const web = await handleOAuthCallback(
      callbackRequest('code=c&state=s'),
      'google',
      failWith('web'),
    );
    expect(web.headers.get('location')).toBe(
      `${ORIGIN}/sign-in?oauth=OAUTH_ACCOUNT_NOT_FOUND`,
    );
    // No client: the state could not be read, the cookie decides.
    const unknown = await handleOAuthCallback(
      callbackRequest('code=c&state=s', BINDING),
      'google',
      failWith(),
    );
    expect(unknown.headers.get('location')).toBe(
      `${ORIGIN}/sign-in?oauth=OAUTH_ACCOUNT_NOT_FOUND`,
    );
  });

  it('without the binding cookie (mobile) a failure links back to the app, never to a URL from the request', async () => {
    const d = deps({
      callback: vi.fn().mockRejectedValue(
        new BackendRequestError({
          status: 404,
          kind: 'not_found',
          retryable: false,
          message: 'x',
          code: 'OAUTH_ACCOUNT_NOT_FOUND',
        }),
      ),
    });
    const res = await handleOAuthCallback(
      callbackRequest('code=c&state=s&returnUrl=exp://evil'),
      'google',
      d,
    );
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain(
      'href="hanlo://auth/oauth?error=OAUTH_ACCOUNT_NOT_FOUND"',
    );
    expect(html).not.toContain('evil');
    expect(res.headers.get('content-security-policy')).toContain(
      "default-src 'none'",
    );
    // L-P16: styled only by the static mint stylesheet, never inline.
    expect(html).toContain('<link rel="stylesheet" href="/oauth-return.css">');
    expect(html).toContain('class="oauth-primary"');
    expect(html).not.toMatch(/<style|style=/u);
    expect(res.headers.get('content-security-policy')).toContain(
      "style-src 'self'",
    );
    expect(res.headers.get('content-security-policy')).not.toContain(
      'unsafe-inline',
    );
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
    // L-P16: styled only by the static mint stylesheet, never inline.
    expect(html).toContain('<link rel="stylesheet" href="/oauth-return.css">');
    expect(html).toContain('class="oauth-primary"');
    expect(html).not.toMatch(/<style|style=/u);
    expect(res.headers.get('content-security-policy')).toContain(
      "style-src 'self'",
    );
    expect(res.headers.get('content-security-policy')).not.toContain(
      'unsafe-inline',
    );
  });
});
