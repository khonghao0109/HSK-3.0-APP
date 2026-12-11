import { createHmac } from 'node:crypto';

import { JwksCache, verifyGoogleIdToken } from './google-id-token';

export const OAUTH_PROVIDERS = ['google', 'facebook'] as const;
export type OAuthProviderName = (typeof OAUTH_PROVIDERS)[number];

export function isOAuthProvider(value: string): value is OAuthProviderName {
  return (OAUTH_PROVIDERS as readonly string[]).includes(value);
}

/** Identity proven by a provider after the code exchange. */
export type ProviderIdentity = {
  provider: OAuthProviderName;
  subject: string;
  /** Lower-cased; null when the provider gave none (Facebook, Q450). */
  email: string | null;
  /** The provider vouches the learner controls this mailbox. */
  emailVerified: boolean;
  /** Q449: only a trusted Google email may join an existing account. */
  emailTrustedForLinking: boolean;
};

export class ProviderError extends Error {
  constructor(
    readonly provider: OAuthProviderName,
    readonly step: string,
  ) {
    super(`${provider} ${step} failed`);
    this.name = 'ProviderError';
  }
}

export type OAuthCredentials = {
  google?: { clientId: string; clientSecret: string };
  facebook?: { appId: string; appSecret: string };
};

type Endpoints = {
  googleAuthorize: string;
  googleCodeExchange: string;
  googleJwks: string;
  facebookAuthorize: string;
  facebookCodeExchange: string;
  facebookMe: string;
};

const FACEBOOK_GRAPH = 'v21.0';
const REAL: Endpoints = {
  googleAuthorize: 'https://accounts.google.com/o/oauth2/v2/auth',
  googleCodeExchange: 'https://oauth2.googleapis.com/token',
  googleJwks: 'https://www.googleapis.com/oauth2/v3/certs',
  facebookAuthorize: `https://www.facebook.com/${FACEBOOK_GRAPH}/dialog/oauth`,
  facebookCodeExchange: `https://graph.facebook.com/${FACEBOOK_GRAPH}/oauth/access_token`,
  facebookMe: `https://graph.facebook.com/${FACEBOOK_GRAPH}/me`,
};

/** Fake provider paths (e2e, NODE_ENV=test only: env validation forbids the base elsewhere). */
function fakeEndpoints(base: string): Endpoints {
  const root = base.replace(/\/+$/u, '');
  return {
    googleAuthorize: `${root}/google/auth`,
    googleCodeExchange: `${root}/google/token`,
    googleJwks: `${root}/google/jwks`,
    facebookAuthorize: `${root}/facebook/dialog`,
    facebookCodeExchange: `${root}/facebook/token`,
    facebookMe: `${root}/facebook/me`,
  };
}

const TIMEOUT_MS = 10_000;

/**
 * F7: a provider body must be a JSON object; anything else (HTML error page,
 * `null`, a cut-off stream or a timeout while reading) is a provider error.
 */
async function readJsonObject(
  response: Response,
  provider: OAuthProviderName,
  step: string,
): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ProviderError(provider, step);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ProviderError(provider, step);
  }
  return body as Record<string, unknown>;
}

/** Q449: Gmail with a verified email, or a verified email of a Google Workspace domain (`hd`). */
export function googleEmailTrusted(identity: {
  email: string | null;
  emailVerified: boolean;
  hd: string | null;
}): boolean {
  if (!identity.email || !identity.emailVerified) return false;
  return (
    identity.email.toLowerCase().endsWith('@gmail.com') || identity.hd !== null
  );
}

/**
 * Google and Facebook behind one shape: authorization URL, then code → identity.
 * Plain `fetch` + `node:crypto` (no SDK, no new dependency). Never logs or
 * returns codes or tokens.
 */
export class OAuthProviders {
  private readonly endpoints: Endpoints;
  private readonly jwks: JwksCache;

  constructor(
    private readonly credentials: OAuthCredentials,
    testBaseUrl: string | undefined,
    private readonly http: typeof fetch = fetch,
  ) {
    this.endpoints = testBaseUrl ? fakeEndpoints(testBaseUrl) : REAL;
    this.jwks = new JwksCache(this.endpoints.googleJwks, async (url) => {
      let response: Response;
      try {
        response = await this.http(url, {
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch {
        throw new ProviderError('google', 'jwks');
      }
      if (!response.ok) throw new ProviderError('google', 'jwks');
      const maxAge = /max-age=(\d+)/u.exec(
        response.headers.get('cache-control') ?? '',
      );
      return {
        body: await readJsonObject(response, 'google', 'jwks'),
        maxAgeSeconds: maxAge ? Number(maxAge[1]) : null,
      };
    });
  }

  enabled(provider: OAuthProviderName): boolean {
    return provider === 'google'
      ? !!this.credentials.google
      : !!this.credentials.facebook;
  }

  authorizationUrl(
    provider: OAuthProviderName,
    input: {
      state: string;
      nonce: string;
      codeChallenge: string;
      redirectUri: string;
    },
  ): string {
    const common = {
      response_type: 'code',
      redirect_uri: input.redirectUri,
      state: input.state,
      code_challenge: input.codeChallenge,
      code_challenge_method: 'S256',
    };
    if (provider === 'google') {
      const params = new URLSearchParams({
        ...common,
        client_id: this.require('google').clientId,
        scope: 'openid email profile',
        nonce: input.nonce,
        prompt: 'select_account',
      });
      return `${this.endpoints.googleAuthorize}?${params.toString()}`;
    }
    const params = new URLSearchParams({
      ...common,
      client_id: this.require('facebook').appId,
      scope: 'public_profile,email',
    });
    return `${this.endpoints.facebookAuthorize}?${params.toString()}`;
  }

  async identify(
    provider: OAuthProviderName,
    input: {
      code: string;
      codeVerifier: string;
      redirectUri: string;
      nonce: string;
      now: Date;
    },
  ): Promise<ProviderIdentity> {
    return provider === 'google'
      ? this.identifyGoogle(input)
      : this.identifyFacebook(input);
  }

  private async identifyGoogle(input: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
    nonce: string;
    now: Date;
  }): Promise<ProviderIdentity> {
    const { clientId, clientSecret } = this.require('google');
    const tokens = await this.postForm(
      'google',
      this.endpoints.googleCodeExchange,
      {
        grant_type: 'authorization_code',
        code: input.code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: input.redirectUri,
        code_verifier: input.codeVerifier,
      },
    );
    const idToken = (tokens as { id_token?: unknown }).id_token;
    if (typeof idToken !== 'string') throw new ProviderError('google', 'token');
    const identity = await verifyGoogleIdToken(
      idToken,
      { clientId, nonce: input.nonce, now: input.now },
      (kid) => this.jwks.get(kid),
    );
    const email = identity.email?.toLowerCase() ?? null;
    return {
      provider: 'google',
      subject: identity.sub,
      email,
      emailVerified: identity.emailVerified,
      emailTrustedForLinking: googleEmailTrusted({ ...identity, email }),
    };
  }

  private async identifyFacebook(input: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
  }): Promise<ProviderIdentity> {
    const { appId, appSecret } = this.require('facebook');
    // POST keeps the app secret and the code out of URLs and access logs.
    const tokens = await this.postForm(
      'facebook',
      this.endpoints.facebookCodeExchange,
      {
        client_id: appId,
        client_secret: appSecret,
        redirect_uri: input.redirectUri,
        code: input.code,
        code_verifier: input.codeVerifier,
      },
    );
    const accessToken = (tokens as { access_token?: unknown }).access_token;
    if (typeof accessToken !== 'string')
      throw new ProviderError('facebook', 'token');
    const meUrl = new URL(this.endpoints.facebookMe);
    meUrl.search = new URLSearchParams({
      fields: 'id,email',
      appsecret_proof: createHmac('sha256', appSecret)
        .update(accessToken)
        .digest('hex'),
    }).toString();
    const me = (await this.getJson('facebook', meUrl, accessToken)) as {
      id?: unknown;
      email?: unknown;
    };
    if (typeof me.id !== 'string' || !/^\d{1,64}$/u.test(me.id)) {
      throw new ProviderError('facebook', 'me');
    }
    return {
      provider: 'facebook',
      subject: me.id,
      email:
        typeof me.email === 'string' && me.email.length > 0
          ? me.email.toLowerCase()
          : null,
      // Q449: Facebook never links by email; a new account verifies its email.
      emailVerified: false,
      emailTrustedForLinking: false,
    };
  }

  private require<P extends OAuthProviderName>(
    provider: P,
  ): NonNullable<OAuthCredentials[P]> {
    const credentials = this.credentials[provider];
    if (!credentials) throw new ProviderError(provider, 'disabled');
    return credentials;
  }

  private async postForm(
    provider: OAuthProviderName,
    url: string,
    form: Record<string, string>,
  ) {
    let response: Response;
    try {
      response = await this.http(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          accept: 'application/json',
        },
        body: new URLSearchParams(form).toString(),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new ProviderError(provider, 'token');
    }
    if (!response.ok) throw new ProviderError(provider, 'token');
    return readJsonObject(response, provider, 'token');
  }

  /** The bearer token goes in a header, never in the URL (security review 5a). */
  private async getJson(
    provider: OAuthProviderName,
    url: URL,
    bearer?: string,
  ) {
    let response: Response;
    try {
      response = await this.http(url, {
        headers: {
          accept: 'application/json',
          ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new ProviderError(provider, 'request');
    }
    if (!response.ok) throw new ProviderError(provider, 'request');
    return readJsonObject(response, provider, 'request');
  }
}
