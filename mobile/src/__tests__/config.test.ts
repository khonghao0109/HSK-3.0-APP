import { allowsLocalHttp, resolveApiBaseUrl } from '../config';

describe('resolveApiBaseUrl', () => {
  describe('non-dev build', () => {
    it('accepts an https URL and drops the trailing slash', () => {
      expect(resolveApiBaseUrl('https://api.example.vn/', false)).toBe(
        'https://api.example.vn',
      );
    });

    it.each([
      'http://localhost:3000',
      'http://api.example.vn',
      'ftp://api.example.vn',
    ])('throws for %s', (url) => {
      expect(() => resolveApiBaseUrl(url, false)).toThrow(/https/);
    });

    it.each(['not a url', 'https://user:secret@api.example.vn'])(
      'rejects %s with the R19 message',
      (url) => {
        expect(() => resolveApiBaseUrl(url, false)).toThrow(/EXPO_PUBLIC_API_BASE_URL/);
      },
    );

    it('throws when the variable is missing', () => {
      expect(() => resolveApiBaseUrl(undefined, false)).toThrow(
        /EXPO_PUBLIC_API_BASE_URL/,
      );
    });
  });

  describe('dev build', () => {
    it.each([
      'http://localhost:3300',
      'http://127.0.0.1:3300',
      'http://10.0.2.2:3300',
      'http://192.168.1.20:3300',
      'http://10.1.2.3:3300',
      'http://172.20.0.5:3300',
      'https://api.example.vn',
    ])('accepts %s', (url) => {
      expect(resolveApiBaseUrl(url, true)).toBe(url);
    });

    it.each([
      'http://api.example.vn',
      'http://8.8.8.8:3000',
      'http://172.32.0.1:3000',
      'http://192.169.0.1:3000',
    ])('rejects cleartext to the public host %s', (url) => {
      expect(() => resolveApiBaseUrl(url, true)).toThrow(/http/);
    });
  });
});

describe('which bundle may use cleartext to a local backend (M7.7d Pha A, A2)', () => {
  const LOCAL = ['http://localhost:3347', 'http://127.0.0.1:3347', 'http://10.0.2.2:3347', 'http://192.168.1.20:3347', 'http://10.1.2.3:3347', 'http://172.20.0.5:3347'];

  it.each([['release'], [undefined], [''], ['production'], ['Development'], ['development ']])(
    'a release bundle (variant %p, not a dev server) refuses http in every case',
    (variant) => {
      const allowed = allowsLocalHttp(false, variant);
      expect(allowed).toBe(false);
      for (const url of [...LOCAL, 'http://api.example.vn', 'http://8.8.8.8']) {
        expect(() => resolveApiBaseUrl(url, allowed)).toThrow(/https/);
      }
      expect(resolveApiBaseUrl('https://api.example.vn', allowed)).toBe('https://api.example.vn');
    },
  );

  it('a development bundle takes http only to loopback, the emulator host and private LAN addresses', () => {
    const allowed = allowsLocalHttp(false, 'development');
    expect(allowed).toBe(true);
    for (const url of LOCAL) expect(resolveApiBaseUrl(url, allowed)).toBe(url);
    for (const url of ['http://api.example.vn', 'http://8.8.8.8:3000', 'http://172.32.0.1', 'http://192.169.0.1', 'http://100.64.0.1']) {
      expect(() => resolveApiBaseUrl(url, allowed)).toThrow(/http/);
    }
  });

  it('the dev server (Expo Go, __DEV__) keeps the local http it had', () => {
    expect(allowsLocalHttp(true, undefined)).toBe(true);
  });
});

describe('getApiBaseUrl reads the variant embedded in the build (Constants.expoConfig.extra)', () => {
  const load = (variant: string | undefined, url: string) => {
    let get: () => string = () => '';
    jest.isolateModules(() => {
      jest.doMock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { extra: variant === undefined ? {} : { appVariant: variant } } } }));
      process.env.EXPO_PUBLIC_API_BASE_URL = url;
      get = jest.requireActual<typeof import('../config')>('../config').getApiBaseUrl;
    });
    return get;
  };
  const dev = (globalThis as { __DEV__?: boolean }).__DEV__;
  const env = process.env.EXPO_PUBLIC_API_BASE_URL;
  beforeEach(() => ((globalThis as { __DEV__?: boolean }).__DEV__ = false));
  afterEach(() => {
    (globalThis as { __DEV__?: boolean }).__DEV__ = dev;
    process.env.EXPO_PUBLIC_API_BASE_URL = env;
    jest.dontMock('expo-constants');
  });

  it('a release build refuses http to the emulator host', () => {
    expect(load('release', 'http://10.0.2.2:3347')).toThrow(/https/);
    expect(load(undefined, 'http://10.0.2.2:3347')).toThrow(/https/);
  });

  it('a development build reaches the emulator host over http', () => {
    expect(load('development', 'http://10.0.2.2:3347')()).toBe('http://10.0.2.2:3347');
  });
});
