import { NextRequest, NextResponse } from 'next/server';

import type { CurrentLegalDocument } from '@/features/legal/legal-documents';
import {
  isSignInTarget,
  signInParams,
  type SignInTarget,
} from '@/features/learner-auth/sign-in-next';
import { BackendRequestError } from '@/lib/api/api-error';

import { setLearnerSessionCookies } from './learner-session-route-handlers';
import {
  OAUTH_WEB_PROVIDERS,
  oauthStartInputSchema,
  type OAuthAuthorizeResult,
  type OAuthCallbackResult,
  type OAuthWebProvider,
} from './oauth-contract';
import { isSameOrigin, noStore, safeResponse } from './session-route-handlers';

/** M2.1e (docs/auth/social-sign-in.md §2.1): the cookie that binds a sign-in to this browser. */
export const OAUTH_BINDING_COOKIE = 'hsk_oauth_binding';
/**
 * GĐ5-TAIL A1: sign-in's checked `next`, kept beside the binding so a failed
 * or cancelled sign-in returns to a sign-in page that still has it. Checked
 * again against the allowlist when read; never a URL taken from the request.
 */
export const OAUTH_NEXT_COOKIE = 'hsk_oauth_next';
const BINDING_PATH = '/api/auth/oauth';
const BINDING_MAX_AGE_SECONDS = 600;

/** Codes the sign-in/sign-up pages know how to explain (oauth-messages.ts). */
const KNOWN_ERRORS = new Set([
  'OAUTH_PROVIDER_DENIED',
  'OAUTH_STATE_INVALID',
  'OAUTH_PROVIDER_ERROR',
  'OAUTH_ACCOUNT_NOT_FOUND',
  'OAUTH_EMAIL_IN_USE',
  'OAUTH_EMAIL_REQUIRED',
  'OAUTH_ACCOUNT_NOT_ALLOWED',
  'ACCOUNT_INACTIVE',
  'ACCOUNT_LOCKED',
  'LEGAL_DOCUMENT_MISMATCH',
  'LEGAL_CONSENT_REQUIRED',
]);
/** Codes that came from a sign-up attempt go back to the sign-up page. */
const SIGN_UP_ERRORS = new Set([
  'OAUTH_EMAIL_REQUIRED',
  'LEGAL_DOCUMENT_MISMATCH',
  'LEGAL_CONSENT_REQUIRED',
]);

export type OAuthHandlerDependencies = {
  appOrigin: string;
  cookieName: string;
  production: boolean;
  nowMs: () => number;
  authorize: (
    provider: OAuthWebProvider,
    body: {
      intent: 'signin' | 'signup';
      client: 'web';
      acceptedDocuments?: CurrentLegalDocument[];
      returnUrl?: string;
    },
  ) => Promise<OAuthAuthorizeResult>;
  callback: (
    provider: OAuthWebProvider,
    body: { code: string; state: string; binding?: string },
  ) => Promise<OAuthCallbackResult>;
  logout: (accessToken: string) => Promise<void>;
};

export function isOAuthWebProvider(value: string): value is OAuthWebProvider {
  return (OAUTH_WEB_PROVIDERS as readonly string[]).includes(value);
}

function setBindingCookie(
  response: NextResponse,
  value: string,
  production: boolean,
  maxAge = BINDING_MAX_AGE_SECONDS,
  name = OAUTH_BINDING_COOKIE,
) {
  response.cookies.set(name, value, {
    httpOnly: true,
    sameSite: 'lax',
    secure: production,
    path: BINDING_PATH,
    maxAge,
  });
}

/**
 * POST /api/auth/oauth/:provider/start — same-origin only (security review
 * 5a: a cross-site GET must not start a sign-up). Sign-up passes on the legal
 * documents the page showed, what the ticked checkbox stands for (Q451, F11).
 */
export async function handleOAuthStart(
  request: NextRequest,
  provider: string,
  deps: OAuthHandlerDependencies,
): Promise<NextResponse> {
  if (!isSameOrigin(request, deps.appOrigin)) return safeResponse(403);
  if (!isOAuthWebProvider(provider)) return safeResponse(404);
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return safeResponse(400);
  }
  const input = oauthStartInputSchema.safeParse(payload);
  if (!input.success) return safeResponse(400);

  // F11: exactly what the page showed next to the ticked checkbox (Q451),
  // never reloaded here, so a change in between is a mismatch, not a consent.
  const acceptedDocuments =
    input.data.intent === 'signup' ? input.data.acceptedDocuments : undefined;
  // R7: the allowlisted page sign-in should land on, kept in the state.
  const returnUrl =
    input.data.intent === 'signin' ? input.data.next : undefined;
  try {
    const result = await deps.authorize(provider, {
      intent: input.data.intent,
      client: 'web',
      ...(acceptedDocuments ? { acceptedDocuments } : {}),
      ...(returnUrl ? { returnUrl } : {}),
    });
    const response = NextResponse.json({
      success: true,
      authorizationUrl: result.authorizationUrl,
    });
    setBindingCookie(response, result.binding, deps.production);
    // A start without next also drops one left by an abandoned attempt.
    setBindingCookie(
      response,
      returnUrl ?? '',
      deps.production,
      returnUrl ? BINDING_MAX_AGE_SECONDS : 0,
      OAUTH_NEXT_COOKIE,
    );
    return noStore(response);
  } catch (error) {
    if (error instanceof BackendRequestError && error.status === 404) {
      return safeResponse(404);
    }
    if (
      error instanceof BackendRequestError &&
      (error.code === 'LEGAL_DOCUMENT_MISMATCH' ||
        error.code === 'LEGAL_CONSENT_REQUIRED')
    ) {
      return noStore(
        NextResponse.json(
          { success: false, error: { code: error.code } },
          { status: 409 },
        ),
      );
    }
    return safeResponse(
      error instanceof BackendRequestError && [400, 429].includes(error.status)
        ? error.status
        : 502,
    );
  }
}

function redirectTo(path: string, deps: OAuthHandlerDependencies) {
  const response = NextResponse.redirect(new URL(path, deps.appOrigin), 303);
  setBindingCookie(response, '', deps.production, 0);
  setBindingCookie(response, '', deps.production, 0, OAUTH_NEXT_COOKIE);
  return noStore(response);
}

function errorRedirect(
  code: string,
  deps: OAuthHandlerDependencies,
  next?: SignInTarget,
) {
  const known = KNOWN_ERRORS.has(code) ? code : 'OAUTH_STATE_INVALID';
  if (SIGN_UP_ERRORS.has(known))
    return redirectTo(`/sign-up?oauth=${known}`, deps);
  const query = new URLSearchParams({
    oauth: known,
    ...(next ? signInParams(next) : {}),
  });
  return redirectTo(`/sign-in?${query.toString()}`, deps);
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/gu, (char) => `&#${char.charCodeAt(0)};`);

/**
 * Mobile (Q452, review 5a): a page with one link back to the app instead of an
 * automatic redirect, so the learner sees which account the app receives.
 * No script, no third-party resource, never cached, never sent as Referer.
 */
function mobileReturnPage(
  result: Extract<OAuthCallbackResult, { kind: 'mobile' }>,
) {
  const target = new URL(result.returnUrl);
  target.searchParams.set('code', result.handoffCode);
  const who = result.maskedEmail
    ? `<p>Tài khoản: <strong>${escapeHtml(result.maskedEmail)}</strong></p>`
    : '';
  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Quay lại ứng dụng Hán Lộ</title><link rel="stylesheet" href="/oauth-return.css"></head><body><main><h1>Đăng nhập thành công</h1>${who}<p>Chỉ bấm nút dưới đây nếu bạn vừa đăng nhập từ ứng dụng Hán Lộ trên máy này.</p><p><a class="oauth-primary" href="${escapeHtml(target.toString())}">Quay lại ứng dụng Hán Lộ</a></p></main></body></html>`;
  return new NextResponse(html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
      'content-security-policy':
        "default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    },
  });
}

/** Default app deep link (Q452); a return URL is never taken from the request. */
const MOBILE_RETURN_URL = 'hanlo://auth/oauth';

function mobileErrorPage(code: string) {
  const known = KNOWN_ERRORS.has(code) ? code : 'OAUTH_STATE_INVALID';
  const target = new URL(MOBILE_RETURN_URL);
  target.searchParams.set('error', known);
  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Đăng nhập không thành công</title><link rel="stylesheet" href="/oauth-return.css"></head><body><main><h1>Đăng nhập không thành công</h1><p><a class="oauth-primary" href="${escapeHtml(target.toString())}">Quay lại ứng dụng Hán Lộ</a></p><p><a href="/sign-in">Đăng nhập trên web</a></p></main></body></html>`;
  return new NextResponse(html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
      'content-security-policy':
        "default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    },
  });
}

/**
 * GET /api/auth/oauth/:provider/callback — the provider sends the browser
 * here. Web: session cookies, then /learn. Mobile: the return page. Errors go
 * back to the sign-in/sign-up page with a fixed code, never to a URL from the
 * request (no open redirect).
 */
export async function handleOAuthCallback(
  request: NextRequest,
  provider: string,
  deps: OAuthHandlerDependencies,
): Promise<NextResponse> {
  const binding = request.cookies.get(OAUTH_BINDING_COOKIE)?.value;
  const storedNext = request.cookies.get(OAUTH_NEXT_COOKIE)?.value;
  const next = isSignInTarget(storedNext) ? storedNext : undefined;
  // F10: once the backend has read the state it says whose sign-in it was
  // (`details.client`). Before that, or when the state is broken, the cookie
  // decides: mobile sign-ins carry none (the app holds its secret).
  const fail = (failure: string, client?: 'web' | 'mobile') =>
    (client ?? (binding ? 'web' : 'mobile')) === 'web'
      ? errorRedirect(failure, deps, next)
      : mobileErrorPage(failure);
  if (!isOAuthWebProvider(provider)) return fail('OAUTH_STATE_INVALID');
  const params = request.nextUrl.searchParams;
  if (params.has('error')) return fail('OAUTH_PROVIDER_DENIED');
  const code = params.get('code');
  const state = params.get('state');
  if (!code || !state || code.length > 2048 || state.length > 100) {
    return fail('OAUTH_STATE_INVALID');
  }

  let result: OAuthCallbackResult;
  try {
    result = await deps.callback(provider, {
      code,
      state,
      ...(binding ? { binding } : {}),
    });
  } catch (error) {
    return fail(
      error instanceof BackendRequestError && error.code
        ? error.code
        : 'OAUTH_STATE_INVALID',
      error instanceof BackendRequestError ? error.details?.client : undefined,
    );
  }

  if (result.kind === 'mobile') return mobileReturnPage(result);
  if (result.session.user.role !== 'user') {
    try {
      await deps.logout(result.session.accessToken);
    } catch {
      // best effort; never log the token
    }
    return errorRedirect('OAUTH_ACCOUNT_NOT_ALLOWED', deps);
  }
  const response = redirectTo(
    isSignInTarget(result.returnUrl) ? result.returnUrl : '/learn',
    deps,
  );
  setLearnerSessionCookies(response, result.session, deps);
  return response;
}
