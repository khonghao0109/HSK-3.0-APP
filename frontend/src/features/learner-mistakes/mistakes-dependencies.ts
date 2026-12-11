import 'server-only';

import { backend } from '@/lib/api/server-backend';
import { parseServerEnv } from '@/lib/config/env-schema';

import type { MistakesHandlerDependencies } from './mistakes-route-handler';

export function mistakesDependencies(): MistakesHandlerDependencies {
  const serverEnv = parseServerEnv();
  return {
    learnerCookieName: serverEnv.LEARNER_SESSION_COOKIE_NAME,
    production: serverEnv.NODE_ENV === 'production',
    requestBackend: (path, options) => backend.request(path, options),
  };
}
