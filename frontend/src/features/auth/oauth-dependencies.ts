import 'server-only';

import { getCurrentLegalDocuments } from '@/features/legal/legal-documents-service';
import { backend } from '@/lib/api/server-backend';
import { serverEnv } from '@/lib/config/server-env';

import {
  backendAuthorizeSchema,
  backendCallbackSchema,
} from './oauth-contract';
import type { OAuthHandlerDependencies } from './oauth-route-handlers';

export function oauthDependencies(): OAuthHandlerDependencies {
  return {
    appOrigin: serverEnv.APP_ORIGIN,
    cookieName: serverEnv.LEARNER_SESSION_COOKIE_NAME,
    production: serverEnv.NODE_ENV === 'production',
    nowMs: Date.now,
    authorize: async (provider, body) =>
      backendAuthorizeSchema.parse(
        await backend.request(`/api/v1/auth/oauth/${provider}/authorize`, {
          method: 'POST',
          body,
        }),
      ).data,
    callback: async (provider, body) =>
      backendCallbackSchema.parse(
        await backend.request(`/api/v1/auth/oauth/${provider}/callback`, {
          method: 'POST',
          body,
        }),
      ).data,
    loadLegalDocuments: getCurrentLegalDocuments,
    logout: async (token) => {
      await backend.request('/api/v1/auth/logout', { method: 'POST', token });
    },
  };
}
