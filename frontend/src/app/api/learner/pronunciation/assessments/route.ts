import type { NextRequest } from 'next/server';

import { handlePronunciationAssessment } from '@/features/learner-pronunciation/pronunciation-route-handler';
import { backend } from '@/lib/api/server-backend';
import { parseServerEnv } from '@/lib/config/env-schema';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const serverEnv = parseServerEnv();
  return handlePronunciationAssessment(request, {
    appOrigin: serverEnv.APP_ORIGIN,
    learnerCookieName: serverEnv.LEARNER_SESSION_COOKIE_NAME,
    production: serverEnv.NODE_ENV === 'production',
    uploadBackend: (path, options) => backend.upload(path, options),
  });
}
