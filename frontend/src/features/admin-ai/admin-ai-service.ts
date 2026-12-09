import 'server-only';

import { backend } from '@/lib/api/server-backend';

import { backendAiRuntimeSchema } from './admin-ai-contract';
import type { AiRuntime } from './admin-ai-values';

/** TL-70: the first read happens in the server component, not through the BFF. */
export async function loadAiRuntime(token: string): Promise<AiRuntime> {
  return backendAiRuntimeSchema.parse(
    await backend.request('/api/v1/admin/ai/runtime', { token }),
  ).data;
}
