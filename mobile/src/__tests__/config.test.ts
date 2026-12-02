import { resolveApiBaseUrl } from '../config';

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
