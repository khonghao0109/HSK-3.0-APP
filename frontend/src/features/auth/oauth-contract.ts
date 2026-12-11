import { z } from 'zod';

import { backendEnvelope } from '@/lib/api/backend-envelope';

import { SIGN_IN_TARGETS } from '@/features/learner-auth/sign-in-next';

import { loginResponseSchema } from './auth-contract';

/** M2.1e: providers a learner may start from the web (Apple stays a toast, Q448). */
export const OAUTH_WEB_PROVIDERS = ['google', 'facebook'] as const;
export type OAuthWebProvider = (typeof OAUTH_WEB_PROVIDERS)[number];

/** F11: the legal versions the sign-up page showed, as the password form sends them. */
const acceptedDocumentSchema = z
  .object({
    type: z.enum(['terms', 'privacy']),
    version: z.string().min(1).max(32),
    sha256: z.string().regex(/^[a-f0-9]{64}$/u),
  })
  .strict();

export const oauthStartInputSchema = z.discriminatedUnion('intent', [
  z
    .object({
      intent: z.literal('signin'),
      // R7: where sign-in goes afterwards, by exact match (sign-in-next.ts).
      next: z.enum(SIGN_IN_TARGETS).optional(),
    })
    .strict(),
  z
    .object({
      intent: z.literal('signup'),
      acceptedDocuments: z.array(acceptedDocumentSchema).max(2).optional(),
    })
    .strict(),
]);

export const backendAuthorizeSchema = backendEnvelope(
  z.object({
    authorizationUrl: z.string().url(),
    binding: z.string().regex(/^[A-Za-z0-9_-]{43}$/u),
  }),
);

export const backendCallbackSchema = backendEnvelope(
  z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('web'),
      session: loginResponseSchema,
      // R7: checked again against the allowlist before it is followed.
      returnUrl: z.string().max(200).optional(),
    }),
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
