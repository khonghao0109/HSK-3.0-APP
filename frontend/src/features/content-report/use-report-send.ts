'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import {
  goToConsent,
  isConsentRequiredResponse,
} from '@/lib/api/learner-session-failure';

import { failureCode } from './report-values';

export type SendFailure = { status: number; code: unknown };

/**
 * POST of the two report forms. Null: the learner is leaving the page (signed
 * out, or consent needed), or a send is already running.
 */
export function useReportSend() {
  const router = useRouter();
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function send<T>(
    path: string,
    body: unknown,
  ): Promise<{ data: T } | { failure: SendFailure } | null> {
    if (sending.current) return null;
    sending.current = true;
    setBusy(true);
    try {
      const response = await fetch(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (isConsentRequiredResponse(response)) {
        goToConsent();
        return null;
      }
      if (response.status === 401) {
        router.replace('/sign-in');
        return null;
      }
      if (!response.ok) {
        return {
          failure: {
            status: response.status,
            code: await failureCode(response),
          },
        };
      }
      return (await response.json()) as { data: T };
    } catch {
      return { failure: { status: 0, code: undefined } };
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return {
    busy,
    send,
    /** False once the dialog was closed while sending: another may be open. */
    stillOpen: () => mounted.current,
  };
}
