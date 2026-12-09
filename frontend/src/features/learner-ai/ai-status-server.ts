import 'server-only';

import { cookies } from 'next/headers';
import { cache } from 'react';
import type { z } from 'zod';

import { backend } from '@/lib/api/server-backend';
import { serverEnv } from '@/lib/config/server-env';

import { aiStatusEnvelopeSchema } from './ai-contract';

type AiStatus = z.infer<typeof aiStatusEnvelopeSchema>['data'];

/**
 * chat-spec §1.3: only a valid `available: true` shows the chat; any failure
 * gives null and hides it. `cache` lets the layout and the page share one read
 * per render.
 */
export const readAiStatus = cache(async (): Promise<AiStatus | null> => {
  const token = (await cookies()).get(
    serverEnv.LEARNER_SESSION_COOKIE_NAME,
  )?.value;
  if (!token) return null;
  try {
    const parsed = aiStatusEnvelopeSchema.safeParse(
      await backend.request('/api/v1/ai/status', { token }),
    );
    return parsed.success ? parsed.data.data : null;
  } catch {
    return null;
  }
});

export const readAiAvailable = async (): Promise<boolean> =>
  (await readAiStatus())?.available === true;
