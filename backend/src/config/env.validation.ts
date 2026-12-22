import * as Joi from 'joi';

import {
  MEDIA_SCANNER_PROVIDERS,
  MEDIA_STORAGE_PROVIDERS,
} from './media.config';
import {
  assertMediaProviders,
  assertJobQueueProvider,
  assertMailProvider,
  assertProductionSecrets,
  DEFAULT_NON_PRODUCTION_ORIGINS,
  normalizeAllowedOrigins,
} from './runtime-security';

function allowedOrigins(environment: 'development' | 'production') {
  return Joi.string().custom((value: unknown, helpers: Joi.CustomHelpers) => {
    if (typeof value !== 'string') return helpers.error('any.invalid');
    try {
      return normalizeAllowedOrigins(value, environment).join(',');
    } catch {
      return helpers.error('any.invalid');
    }
  });
}

function validateMailpitUrl(value: unknown, helpers: Joi.CustomHelpers) {
  if (typeof value !== 'string') return helpers.error('any.invalid');
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return helpers.error('any.invalid');
    }
    if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
      return helpers.error('any.invalid');
    }
    return value;
  } catch {
    return helpers.error('any.invalid');
  }
}

function validateAppPublicUrl(
  value: unknown,
  helpers: Joi.CustomHelpers,
  environment: 'development' | 'production' | 'test',
) {
  if (typeof value !== 'string') return helpers.error('any.invalid');
  try {
    const parsed = new URL(value);
    if (environment === 'production' && parsed.protocol !== 'https:') {
      return helpers.error('any.invalid');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return helpers.error('any.invalid');
    }
    if (parsed.pathname !== '/' && parsed.pathname !== '') {
      return helpers.error('any.invalid');
    }
    if (parsed.search || parsed.hash) {
      return helpers.error('any.invalid');
    }
    if (parsed.username || parsed.password) {
      return helpers.error('any.invalid');
    }
    return parsed.origin;
  } catch {
    return helpers.error('any.invalid');
  }
}

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),

  PORT: Joi.number().default(3000),
  TRUST_PROXY_HOPS: Joi.number().integer().min(0).default(1),

  DATABASE_URL: Joi.string().required(),

  JWT_SECRETS: Joi.string().required(),
  JWT_ACTIVE_KID: Joi.string().required(),
  AUTH_PASSWORD_PEPPER: Joi.when('NODE_ENV', {
    is: 'production',
    then: Joi.string().required(),
    otherwise: Joi.string().min(16).optional(),
  }),
  ALLOWED_ORIGINS: Joi.when('NODE_ENV', {
    is: 'production',
    then: allowedOrigins('production').required(),
    otherwise: allowedOrigins('development').default(
      DEFAULT_NON_PRODUCTION_ORIGINS,
    ),
  }),
  APP_PUBLIC_URL: Joi.when('NODE_ENV', {
    is: 'production',
    then: Joi.string()
      .custom((val, helpers) =>
        validateAppPublicUrl(val, helpers, 'production'),
      )
      .required(),
    otherwise: Joi.string()
      .custom((val, helpers) =>
        validateAppPublicUrl(val, helpers, 'development'),
      )
      .default('http://localhost:3000'),
  }),

  // Real adapters unless a test double is named; see assertMediaProviders.
  MEDIA_STORAGE_PROVIDER: Joi.string()
    .valid(...MEDIA_STORAGE_PROVIDERS)
    .default('s3'),
  MEDIA_SCANNER_PROVIDER: Joi.string()
    .valid(...MEDIA_SCANNER_PROVIDERS)
    .default('clamav'),
  JOB_QUEUE_PROVIDER: Joi.string().valid('pgboss', 'memory').default('pgboss'),
  MAIL_PROVIDER: Joi.string().valid('ses', 'mailpit', 'memory').default('ses'),
  MAIL_FROM: Joi.string().email({ tlds: false }).required(),
  MAIL_SES_REGION: Joi.when('MAIL_PROVIDER', {
    is: 'ses',
    then: Joi.string().required(),
    otherwise: Joi.string().optional(),
  }),
  MAIL_MAILPIT_URL: Joi.when('MAIL_PROVIDER', {
    is: 'mailpit',
    then: Joi.string().custom(validateMailpitUrl).required(),
    otherwise: Joi.string().custom(validateMailpitUrl).optional(),
  }),
  MEDIA_STORAGE_BUCKET: Joi.when('MEDIA_STORAGE_PROVIDER', {
    is: 'memory',
    then: Joi.string().optional(),
    otherwise: Joi.string().min(3).max(63).required(),
  }),
  MEDIA_STORAGE_REGION: Joi.when('MEDIA_STORAGE_PROVIDER', {
    is: 'memory',
    then: Joi.string().optional(),
    otherwise: Joi.string().required(),
  }),
  MEDIA_STORAGE_ENDPOINT: Joi.string()
    .uri({ scheme: ['https'] })
    .optional(),
  MEDIA_SIGNING_SECRET: Joi.string().min(32).required(),
  // Verify-only overlap secret for a bounded rotation window (B-07).
  MEDIA_SIGNING_SECRET_PREVIOUS: Joi.string().min(32).optional(),
  // Admin preview grants; learner grants are fixed at 300 s.
  MEDIA_ACCESS_TTL_SECONDS: Joi.number()
    .integer()
    .min(60)
    .max(600)
    .default(300),
  MEDIA_SCANNER_HOST: Joi.when('MEDIA_SCANNER_PROVIDER', {
    is: 'test',
    then: Joi.string().optional(),
    otherwise: Joi.string().hostname().required(),
  }),
  MEDIA_SCANNER_PORT: Joi.number().integer().min(1).max(65535).default(3310),
  MEDIA_INGESTION_ENABLED: Joi.boolean().default(false),
  // M2.3a: A.6b placement routes; off unless exactly "true".
  PLACEMENT_ENABLED: Joi.boolean().default(false),
  // M7.4c3 (ADR-010 §7): AI chat gateway; off unless exactly "true".
  AI_CHAT_ENABLED: Joi.boolean().default(false),
  AI_DAILY_TURNS: Joi.number().integer().min(1).default(10),
  // Unset caps make the chat route refuse; they never mean "unlimited".
  AI_PROJECT_DAILY_CAP: Joi.number().integer().positive().optional(),
  AI_PROJECT_PER_MINUTE_CAP: Joi.number().integer().positive().optional(),
  AI_RAG_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .optional(),
  AI_RAG_SHARED_SECRET: Joi.string().min(32).optional(),
  // M3.8d (Q561): subtitle drafts by Gemini; off unless exactly "true".
  VIDEO_SUBTITLE_DRAFT_ENABLED: Joi.boolean().default(false),
  // M2.1e (Q448): a provider is on only when both its id and secret are set.
  GOOGLE_OAUTH_CLIENT_ID: Joi.string().max(200).optional(),
  GOOGLE_OAUTH_CLIENT_SECRET: Joi.string().max(200).optional(),
  FACEBOOK_APP_ID: Joi.string()
    .pattern(/^\d{5,32}$/)
    .optional(),
  FACEBOOK_APP_SECRET: Joi.string().max(200).optional(),
  // Exact Expo Go return URLs (comma-separated) for local mobile testing;
  // refused in production (security review 5a).
  OAUTH_MOBILE_DEV_RETURN_URLS: Joi.when('NODE_ENV', {
    is: 'production',
    then: Joi.forbidden(),
    otherwise: Joi.string().max(1000).optional(),
  }),
  // Fake provider base URL for e2e only; refused outside NODE_ENV=test.
  OAUTH_TEST_PROVIDER_BASE_URL: Joi.when('NODE_ENV', {
    is: 'test',
    then: Joi.string()
      .uri({ scheme: ['http'] })
      .optional(),
    otherwise: Joi.forbidden(),
  }),
  // Q569: fake Google Dịch for e2e only; refused outside NODE_ENV=test.
  DICTIONARY_TRANSLATE_URL: Joi.when('NODE_ENV', {
    is: 'test',
    then: Joi.string()
      .uri({ scheme: ['http'] })
      .optional(),
    otherwise: Joi.forbidden(),
  }),
  MEDIA_INGESTION_MAX_CONCURRENCY: Joi.number()
    .integer()
    .min(1)
    .max(16)
    .default(4),
  MEDIA_UPLOAD_TIMEOUT_MS: Joi.number()
    .integer()
    .min(1000)
    .max(120000)
    .default(30000),
  MEDIA_METRICS_BEARER_TOKEN: Joi.string().min(32).required(),
  MEDIA_METRICS_BEARER_TOKEN_PREVIOUS: Joi.string().min(32).optional(),
  MEDIA_METRICS_HOST: Joi.when('NODE_ENV', {
    is: 'production',
    then: Joi.string()
      .ip({ version: ['ipv4', 'ipv6'] })
      .required(),
    otherwise: Joi.string()
      .ip({ version: ['ipv4', 'ipv6'] })
      .default('127.0.0.1'),
  }),
  MEDIA_METRICS_PORT: Joi.when('NODE_ENV', {
    is: 'production',
    then: Joi.number().integer().min(1).max(65535).required(),
    otherwise: Joi.number().integer().min(0).max(65535).default(9464),
  }),
  MEDIA_METRICS_DB_STATEMENT_TIMEOUT_MS: Joi.number()
    .integer()
    .min(50)
    .max(4000)
    .default(750),
  MEDIA_METRICS_COLLECTION_TIMEOUT_MS: Joi.number()
    .integer()
    .min(10)
    .max(4500)
    .default(1000),
  MEDIA_METRICS_CACHE_TTL_MS: Joi.number()
    .integer()
    .min(0)
    .max(60000)
    .default(5000),
  MEDIA_METRICS_STALE_TTL_MS: Joi.number()
    .integer()
    .min(1000)
    .max(300000)
    .default(60000),

  JWT_EXPIRES_IN: Joi.string().default('15m'),
  AUTH_REFRESH_TOKEN_TTL_DAYS: Joi.number()
    .integer()
    .min(1)
    .max(90)
    .default(30),
}).custom((environment: unknown, helpers: Joi.CustomHelpers) => {
  if (!isEnvironmentRecord(environment)) return helpers.error('any.invalid');
  if (environment.MEDIA_METRICS_PORT === environment.PORT) {
    return helpers.error('any.invalid');
  }
  if (
    Number(environment.MEDIA_METRICS_DB_STATEMENT_TIMEOUT_MS) >=
    Number(environment.MEDIA_METRICS_COLLECTION_TIMEOUT_MS)
  ) {
    return helpers.error('any.invalid');
  }
  if (
    Number(environment.MEDIA_METRICS_CACHE_TTL_MS) >=
    Number(environment.MEDIA_METRICS_STALE_TTL_MS)
  ) {
    return helpers.error('any.invalid');
  }
  try {
    assertMediaProviders(environment);
    assertJobQueueProvider(environment);
    assertMailProvider(environment);
  } catch {
    return helpers.error('any.invalid');
  }
  if (environment.NODE_ENV !== 'production') return environment;
  try {
    assertProductionSecrets(environment);
    return environment;
  } catch {
    return helpers.error('any.invalid');
  }
});

function isEnvironmentRecord(
  value: unknown,
): value is Record<string, string | undefined> {
  return typeof value === 'object' && value !== null;
}
