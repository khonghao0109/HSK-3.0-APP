'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import type { CurrentLegalDocument } from '@/features/legal/legal-documents';

import type { SignInTarget } from './sign-in-next';

import {
  OAUTH_CONSENT_FIRST,
  OAUTH_START_FAILED,
  oauthErrorMessage,
} from './oauth-messages';

const COMING_SOON = 'Tính năng sắp ra mắt.';

/**
 * `switchLink` is a slot for the page's `.wa-switch` line: the web sample has
 * "Chưa có tài khoản? Tạo tài khoản" (and the sign-up mirror), the mobile
 * screen deliberately has no such link, so the page owns it and passes it in
 * (M2.10c). Rendering without the slot keeps the mobile content unchanged.
 */
export function LearnerAuthAlternatives({
  switchLink,
  terms,
  oauth,
}: {
  switchLink?: ReactNode;
  /** Replaces the passive legal line; sign-up passes null, its mandatory
   *  checkbox sits above the submit button (Q439). */
  terms?: ReactNode;
  /**
   * M2.1e: Google/Facebook. `consented` is the sign-up checkbox (Q451: the
   * buttons only run once it is ticked); `error` is the page's `?oauth=` code.
   * Without it the buttons keep the "coming soon" toast.
   */
  oauth?: {
    intent: 'signin' | 'signup';
    consented?: boolean;
    error?: string;
    /** F11: the versions the sign-up page shows, sent as the password form does. */
    acceptedDocuments?: readonly CurrentLegalDocument[];
    /** R3: the page could not read the current versions, so it has none to send. */
    legalReadFailed?: boolean;
    /** R7: sign-in's allowlisted `next`, kept by the backend through the provider. */
    next?: SignInTarget;
  };
} = {}) {
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const triggerToast = (message: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToastMessage(message);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2400);
  };

  const [starting, setStarting] = useState(false);
  const oauthError = oauthErrorMessage(oauth?.error);

  const startOAuth = async (provider: 'google' | 'facebook') => {
    if (!oauth) {
      triggerToast(COMING_SOON);
      return;
    }
    if (oauth.intent === 'signup' && !oauth.consented) {
      triggerToast(OAUTH_CONSENT_FIRST);
      return;
    }
    if (oauth.intent === 'signup' && oauth.legalReadFailed) {
      triggerToast(OAUTH_START_FAILED);
      return;
    }
    if (starting) return;
    setStarting(true);
    try {
      const response = await fetch(`/api/auth/oauth/${provider}/start`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          oauth.intent === 'signup'
            ? // R3: `[]` when no version exists, as the backend expects.
              {
                intent: 'signup',
                acceptedDocuments: oauth.acceptedDocuments ?? [],
              }
            : {
                intent: oauth.intent,
                ...(oauth.next ? { next: oauth.next } : {}),
              },
        ),
      });
      const body = (await response.json().catch(() => null)) as {
        authorizationUrl?: unknown;
        error?: { code?: unknown };
      } | null;
      const legal = body?.error?.code;
      if (
        response.status === 409 &&
        (legal === 'LEGAL_DOCUMENT_MISMATCH' ||
          legal === 'LEGAL_CONSENT_REQUIRED')
      ) {
        // F11: the terms changed since this page was shown: reload it to show
        // the new versions, with the Q469 sentence.
        window.location.assign(`/sign-up?oauth=${legal}`);
        setStarting(false);
        return;
      }
      if (response.ok && typeof body?.authorizationUrl === 'string') {
        // A navigation, not a form post: CSP form-action stays 'self'.
        window.location.assign(body.authorizationUrl);
        // Back from the provider may restore this page from bfcache: keep the buttons usable.
        setStarting(false);
        return;
      }
      triggerToast(response.status === 404 ? COMING_SOON : OAUTH_START_FAILED);
    } catch {
      triggerToast(OAUTH_START_FAILED);
    }
    setStarting(false);
  };

  return (
    <>
      {oauthError && (
        <p className="alert alert--error" role="alert">
          {oauthError}
          {oauth?.error === 'OAUTH_ACCOUNT_NOT_FOUND' && (
            <>
              {' '}
              <Link href="/sign-up">Tạo tài khoản</Link>
            </>
          )}
        </p>
      )}
      <p className="divider-text auth__divider">hoặc</p>
      <div className="auth__social">
        <button
          className="social-btn"
          type="button"
          aria-disabled={starting || undefined}
          onClick={() => void startOAuth('google')}
        >
          <svg aria-hidden="true">
            <use href="#logo-google" />
          </svg>
          Tiếp tục với Google
        </button>
        <button
          className="social-btn"
          type="button"
          onClick={() => triggerToast(COMING_SOON)}
        >
          <svg aria-hidden="true">
            <use href="#logo-apple" />
          </svg>
          Tiếp tục với Apple
        </button>
        <button
          className="social-btn"
          type="button"
          aria-disabled={starting || undefined}
          onClick={() => void startOAuth('facebook')}
        >
          <svg aria-hidden="true">
            <use href="#logo-facebook" />
          </svg>
          Tiếp tục với Facebook
        </button>
      </div>

      {switchLink}

      {terms !== undefined ? (
        terms
      ) : (
        <p className="auth__terms">
          {/* `{' '}` giữ đúng khoảng cách của mẫu khi bản web ẩn `<br>`; trên
            mobile khoảng trắng cuối dòng bị CSS bỏ nên không xê dịch pixel. */}
          Bằng việc tiếp tục, bạn đồng ý với <br />
          <Link href="/terms">Điều khoản sử dụng</Link> và{' '}
          <Link href="/privacy">Chính sách bảo mật</Link>
        </p>
      )}

      <div className="toast-region" role="status" aria-live="polite">
        {toastMessage && <div className="toast">{toastMessage}</div>}
      </div>
    </>
  );
}
