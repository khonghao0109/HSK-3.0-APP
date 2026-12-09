import 'server-only';

import { cookies } from 'next/headers';
import { cache } from 'react';

import { backend } from '@/lib/api/server-backend';
import { serverEnv } from '@/lib/config/server-env';

import { aiStatusEnvelopeSchema } from './ai-contract';

/**
 * chat-spec §1.3: only a valid `available: true` shows the chat; any failure
 * hides it. `cache` lets the layout and the page share one read per render.
 */
export const readAiAvailable = cache(async (): Promise<boolean> => {
  const token = (await cookies()).get(
    serverEnv.LEARNER_SESSION_COOKIE_NAME,
  )?.value;
  if (!token) return false;
  try {
    const parsed = aiStatusEnvelopeSchema.safeParse(
      await backend.request('/api/v1/ai/status', { token }),
    );
    return parsed.success && parsed.data.data.available;
  } catch {
    return false;
  }
});
