import { z } from 'zod';

import { backendEnvelope } from '@/lib/api/backend-envelope';

import { loginResponseSchema } from './auth-contract';

/** M2.1e: providers a learner may start from the web (Apple stays a toast, Q448). */
export const OAUTH_WEB_PROVIDERS = ['google', 'facebook'] as const;
export type OAuthWebProvider = (typeof OAUTH_WEB_PROVIDERS)[number];

export const oauthStartInputSchema = z.object({
  intent: z.enum(['signin', 'signup']),
});

export const backendAuthorizeSchema = backendEnvelope(
  z.object({
    authorizationUrl: z.string().url(),
    binding: z.string().regex(/^[A-Za-z0-9_-]{43}$/u),
  }),
);

export const backendCallbackSchema = backendEnvelope(
  z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('web'), session: loginResponseSchema }),
    z.object({
      kind: z.literal('mobile'),
      returnUrl: z.string().min(1),
      handoffCode: z.string().regex(/^[A-Za-z0-9_-]{43}$/u),
      maskedEmail: z.string().max(320).optional(),
    }),
  ]),
);

export type OAuthStartInput = z.infer<typeof oauthStartInputSchema>;
export type OAuthAuthorizeResult = z.infer<
  typeof backendAuthorizeSchema
>['data'];
export type OAuthCallbackResult = z.infer<typeof backendCallbackSchema>['data'];
