import { z } from 'zod';

import type { components } from './backend-generated-types';

type Schemas = components['schemas'];

/** docs/api/api.md §1: every JSON response is `{ success, data | error, meta }`. */
const metaSchema = z.object({ requestId: z.string(), timestamp: z.string() });

export const successEnvelope = <T extends z.ZodType>(data: T) =>
  z.object({ success: z.literal(true), data, meta: metaSchema });

// A.2: refresh tokens are 32 random bytes, base64url, exactly 43 characters.
const refreshTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

const tokenDataSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: refreshTokenSchema,
  refreshTokenExpiresAt: z.iso.datetime(),
});

const authUserSchema = z.object({
  id: z.number().int().positive(),
  email: z.string(),
  role: z.enum(['user', 'admin']),
});

const legalDocumentSchema = z.object({
  type: z.enum(['terms', 'privacy']),
  version: z.string(),
  sha256: z.string(),
  effectiveAt: z.string(),
});

const errorEnvelopeSchema = z.object({
  success: z.literal(false),
  error: z.object({ code: z.string(), message: z.string() }),
});

export type AuthTokens = z.infer<typeof tokenDataSchema>;
export type AuthUser = z.infer<typeof authUserSchema>;
export type CurrentLegalDocument = z.infer<typeof legalDocumentSchema>;
export type AcceptedDocument = Schemas['AcceptedDocumentDto'];
export type RegisterBody = Schemas['RegisterDto'];
export type LoginBody = Schemas['LoginDto'];
export type PasswordResetRequestBody = Schemas['RequestPasswordResetDto'];

// Compile-time drift check against backend-generated-types.ts (H.10 OpenAPI).
export type Assignable<From, To> = From extends To ? true : never;
const contractMatchesOpenApi: [
  Assignable<AuthTokens, Pick<Schemas['AuthTokenResponseDto'], keyof AuthTokens>>,
  Assignable<Schemas['AuthTokenResponseDto'], AuthTokens>,
  Assignable<AuthUser, Schemas['AuthUserDto']>,
  Assignable<Schemas['AuthUserDto'], AuthUser>,
  Assignable<CurrentLegalDocument, Schemas['CurrentLegalDocumentDto']>,
  Assignable<Schemas['CurrentLegalDocumentDto'], CurrentLegalDocument>,
] = [true, true, true, true, true, true];
void contractMatchesOpenApi;

export function parseTokenResponse(body: unknown): AuthTokens {
  return successEnvelope(tokenDataSchema).parse(body).data;
}

export function parseMeResponse(body: unknown): AuthUser {
  return successEnvelope(z.object({ user: authUserSchema })).parse(body).data.user;
}

export function parseCurrentLegalDocuments(body: unknown): CurrentLegalDocument[] {
  return successEnvelope(z.array(legalDocumentSchema)).parse(body).data;
}

/** `null` when the body is not the backend error envelope (edge HTML, proxy page). */
export function parseErrorEnvelope(body: unknown): { code: string; message: string } | null {
  const result = errorEnvelopeSchema.safeParse(body);
  return result.success ? result.data.error : null;
}
