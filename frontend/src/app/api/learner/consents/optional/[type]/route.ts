import type { NextRequest } from 'next/server';

import {
  handleOptionalConsent,
  handleOptionalConsentRead,
  type ConsentHandlerDependencies,
} from '@/features/legal/consent-route-handler';
import { backend } from '@/lib/api/server-backend';
import { parseServerEnv } from '@/lib/config/env-schema';

export const dynamic = 'force-dynamic';

type Context = RouteContext<'/api/learner/consents/optional/[type]'>;

function dependencies(): ConsentHandlerDependencies {
  const serverEnv = parseServerEnv();
  return {
    appOrigin: serverEnv.APP_ORIGIN,
    learnerCookieName: serverEnv.LEARNER_SESSION_COOKIE_NAME,
    production: serverEnv.NODE_ENV === 'production',
    requestBackend: (path, options) => backend.request(path, options),
  };
}

export async function GET(request: NextRequest, context: Context) {
  const { type } = await context.params;
  return handleOptionalConsentRead(request, type, dependencies());
}

export async function PUT(request: NextRequest, context: Context) {
  const { type } = await context.params;
  return handleOptionalConsent(request, type, dependencies());
}
