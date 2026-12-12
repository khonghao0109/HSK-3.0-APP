import { describe, expect, it } from 'vitest';

import {
  buildContentSecurityPolicy,
  generateCspNonce,
  isValidCspNonce,
} from './content-security-policy';

describe('production content security policy', () => {
  it('generates a cryptographically random base64 nonce per request', () => {
    const first = generateCspNonce();
    const second = generateCspNonce();

    expect(isValidCspNonce(first)).toBe(true);
    expect(isValidCspNonce(second)).toBe(true);
    expect(first).not.toBe(second);
  });

  it('uses a strict production script and media policy', () => {
    const nonce = generateCspNonce();
    const policy = buildContentSecurityPolicy(nonce, false);

    expect(policy).toContain(
      `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    );
    expect(policy).not.toContain("'unsafe-inline'");
    expect(policy).not.toContain("'unsafe-eval'");
    // R12 (TL-149): blob URL do chính app tạo từ byte same-origin qua BFF.
    const directives = policy.split(';').map((part) => part.trim());
    const mediaSrc = directives.find((part) => part.startsWith('media-src '));
    expect(mediaSrc).toBe("media-src 'self' blob:");
    expect(mediaSrc).not.toContain('https:');
    expect(mediaSrc).not.toContain('*');
    expect(mediaSrc).not.toContain('data:');
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("base-uri 'self'");
    expect(policy).toContain("form-action 'self'");
  });

  it('opens frame-src to youtube-nocookie only when asked (M3.8b, the video player)', () => {
    const nonce = generateCspNonce();
    const plain = buildContentSecurityPolicy(nonce, false);
    expect(plain).not.toContain('frame-src');

    const player = buildContentSecurityPolicy(nonce, false, {
      youtubeEmbed: true,
    });
    const directives = player.split(';').map((part) => part.trim());
    const frameSrc = directives.filter((part) => part.startsWith('frame-src'));
    expect(frameSrc).toEqual(['frame-src https://www.youtube-nocookie.com']);
    expect(frameSrc[0]).not.toMatch(
      /https:(?!\/\/www\.youtube-nocookie\.com)|\*/u,
    );
    // script-src stays nonce + strict-dynamic: the player script is inserted by a trusted script.
    expect(player).toContain(
      `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    );
    expect(player.match(/script-src[^;]*/u)?.[0]).not.toContain('youtube');
    expect(player).toContain("frame-ancestors 'none'");
  });

  it('limits unsafe-eval to development without allowing inline scripts', () => {
    const policy = buildContentSecurityPolicy(generateCspNonce(), true);

    expect(policy).toContain("'unsafe-eval'");
    expect(policy.match(/script-src[^;]*/u)?.[0]).not.toContain(
      "'unsafe-inline'",
    );
  });
});
