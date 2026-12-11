import { OAuthProviders, ProviderError } from './oauth-providers';

const google = { clientId: 'test-client', clientSecret: 'test-google-secret' };
const facebook = { appId: '1234567890', appSecret: 'test-facebook-secret' };
const input = {
  code: 'c',
  codeVerifier: 'v'.repeat(43),
  redirectUri: 'http://localhost:3000/api/auth/oauth/x/callback',
  nonce: 'n',
  now: new Date('2026-12-11T12:00:00Z'),
};

/** A fake `fetch` that answers per path; never reaches the network. */
function http(routes: Record<string, () => Promise<Response>>): typeof fetch {
  return ((url: string | URL) => {
    const path = new URL(String(url)).pathname;
    const route = Object.entries(routes).find(([suffix]) =>
      path.endsWith(suffix),
    );
    return route
      ? route[1]()
      : Promise.resolve(new Response('{}', { status: 404 }));
  }) as typeof fetch;
}

const reason = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return 'accepted';
  } catch (error) {
    return error instanceof ProviderError
      ? `ProviderError:${error.step}`
      : `other:${String(error)}`;
  }
};
const networkDown = () => Promise.reject(new TypeError('fetch failed'));
const notJson = () =>
  Promise.resolve(new Response('<html>oops</html>', { status: 200 }));
const jsonNull = () => Promise.resolve(new Response('null', { status: 200 }));
const fbToken = () =>
  Promise.resolve(Response.json({ access_token: 'fake-access-token' }));

// F7: network errors, timeouts and bodies that are not a JSON object are provider errors (502), never 500.
describe('OAuthProviders error mapping (F7)', () => {
  it.each([
    ['token request fails', { '/google/token': networkDown }],
    ['token body is not JSON', { '/google/token': notJson }],
    ['token body is null', { '/google/token': jsonNull }],
  ])('Google: %s', async (_name, routes) => {
    const providers = new OAuthProviders(
      { google },
      'http://fake.test',
      http(routes),
    );
    expect(await reason(providers.identify('google', input))).toMatch(
      /^ProviderError:/,
    );
  });

  it.each([
    ['JWKS request fails', networkDown],
    ['JWKS body is not JSON', notJson],
    ['JWKS body is null', jsonNull],
  ])('Google: %s', async (_name, jwks) => {
    const enc = (v: unknown) =>
      Buffer.from(JSON.stringify(v)).toString('base64url');
    const idToken = `${enc({ alg: 'RS256', kid: 'k1' })}.${enc({ sub: '1' })}.c2ln`;
    const providers = new OAuthProviders(
      { google },
      'http://fake.test',
      http({
        '/google/token': () =>
          Promise.resolve(Response.json({ id_token: idToken })),
        '/google/jwks': jwks,
      }),
    );
    expect(await reason(providers.identify('google', input))).toMatch(
      /^ProviderError:/,
    );
  });

  it.each([
    ['token request fails', { '/facebook/token': networkDown }],
    ['token body is not JSON', { '/facebook/token': notJson }],
    [
      '/me request fails',
      { '/facebook/token': fbToken, '/facebook/me': networkDown },
    ],
    [
      '/me body is not JSON',
      { '/facebook/token': fbToken, '/facebook/me': notJson },
    ],
    [
      '/me body is null',
      { '/facebook/token': fbToken, '/facebook/me': jsonNull },
    ],
  ])('Facebook: %s', async (_name, routes) => {
    const providers = new OAuthProviders(
      { facebook },
      'http://fake.test',
      http(routes),
    );
    expect(await reason(providers.identify('facebook', input))).toMatch(
      /^ProviderError:/,
    );
  });
});
