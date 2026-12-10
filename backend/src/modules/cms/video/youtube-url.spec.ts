import { parseYoutubeVideoId } from './youtube-url';

const ID = 'dQw4w9WgXcQ';

describe('parseYoutubeVideoId', () => {
  it.each([
    [`https://www.youtube.com/watch?v=${ID}`],
    [`https://m.youtube.com/watch?v=${ID}`],
    [`https://youtube.com/watch?v=${ID}`],
    [`https://youtu.be/${ID}`],
    [`https://youtu.be/${ID}/`],
    [`https://youtu.be/${ID}?t=42`],
    [`https://www.youtube.com/watch?v=${ID}&t=42s&list=PL123`],
    [`HTTPS://WWW.YOUTUBE.COM/watch?v=${ID}`],
    [`https://www.youtube.com:443/watch?v=${ID}`],
    [`  https://www.youtube.com/watch?v=${ID}  `],
  ])('accepts %s', (url) => {
    expect(parseYoutubeVideoId(url)).toBe(ID);
  });

  it.each([
    ['another host', `https://evil.example/watch?v=${ID}`],
    [
      'a host that only starts with youtube.com',
      `https://youtube.com.evil.example/watch?v=${ID}`,
    ],
    [
      'a host that ends with youtube.com',
      `https://notyoutube.com/watch?v=${ID}`,
    ],
    ['a trailing-dot host', `https://www.youtube.com./watch?v=${ID}`],
    [
      'userinfo before the host',
      `https://evil.example@www.youtube.com/watch?v=${ID}`,
    ],
    [
      'a backslash userinfo trick',
      `https://evil.example\\@www.youtube.com/watch?v=${ID}`,
    ],
    ['http', `http://www.youtube.com/watch?v=${ID}`],
    ['javascript:', `javascript:alert(1)//www.youtube.com/watch?v=${ID}`],
    ['a non-default port', `https://www.youtube.com:8443/watch?v=${ID}`],
    [
      'a playlist-only URL',
      'https://www.youtube.com/playlist?list=PL1234567890',
    ],
    ['watch without v', 'https://www.youtube.com/watch?list=PL1234567890'],
    ['two v parameters', `https://www.youtube.com/watch?v=${ID}&v=${ID}`],
    ['a short id', 'https://www.youtube.com/watch?v=dQw4w9WgXc'],
    ['a long id', `https://www.youtube.com/watch?v=${ID}X`],
    [
      'an id with a bad character',
      'https://www.youtube.com/watch?v=dQw4w9WgX.Q',
    ],
    ['shorts', `https://www.youtube.com/shorts/${ID}`],
    ['embed', `https://www.youtube.com/embed/${ID}`],
    ['youtu.be with two segments', `https://youtu.be/${ID}/extra`],
    ['youtu.be without id', 'https://youtu.be/'],
    ['not a URL', 'dQw4w9WgXcQ'],
    ['an empty string', ''],
    [
      'a URL longer than 2048 characters',
      `https://www.youtube.com/watch?v=${ID}&x=${'a'.repeat(2048)}`,
    ],
  ])('rejects %s', (_label, url) => {
    expect(parseYoutubeVideoId(url)).toBeNull();
  });
});
