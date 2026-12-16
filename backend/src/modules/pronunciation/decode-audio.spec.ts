import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { audioFormat, decodeAudio } from './decode-audio';
import { indexFirst } from './mp4-index';

/** A PCM WAV file at 16 kHz mono; `bits` 32 writes floats. */
function wav(samples: number[], bits: 16 | 32 = 16): Buffer {
  const body = Buffer.alloc((samples.length * bits) / 8);
  samples.forEach((v, i) =>
    bits === 16
      ? body.writeInt16LE(Math.round(v * 32767), i * 2)
      : body.writeFloatLE(v, i * 4),
  );
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + body.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(bits === 16 ? 1 : 3, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(16000, 24);
  head.writeUInt32LE((16000 * bits) / 8, 28);
  head.writeUInt16LE(bits / 8, 32);
  head.writeUInt16LE(bits, 34);
  head.write('data', 36);
  head.writeUInt32LE(body.length, 40);
  return Buffer.concat([head, body]);
}
const sine = (seconds: number) =>
  Array.from(
    { length: seconds * 16000 },
    (_, i) => 0.5 * Math.sin((2 * Math.PI * 200 * i) / 16000),
  );
const coded = (code: string, status: number) => ({
  response: { code },
  status,
});

describe('audioFormat', () => {
  it.each([
    ['matroska', Buffer.from('1a45dfa3000000000000000000', 'hex')],
    ['mov', Buffer.from('....ftypM4A ')],
    ['wav', wav([0])],
    ['ogg', Buffer.from('OggS........')],
    ['aac', Buffer.from('fff150800000000000000000', 'hex')],
  ])('knows %s by its first bytes', (format, file) => {
    expect(audioFormat(file)).toBe(format);
  });

  it.each([
    ['a playlist', Buffer.from('#EXTM3U\n#EXTINF:1,\nhttp://10.0.0.1/a\n')],
    ['an mp3', Buffer.from('ID3\x03........')],
    ['nothing', Buffer.alloc(0)],
  ])('refuses %s', (_name, file) => {
    expect(audioFormat(file)).toBeNull();
  });
});

describe('indexFirst', () => {
  const box = (type: string, body: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(8 + body.length, 0);
    head.write(type, 4);
    return Buffer.concat([head, body]);
  };
  const nest = (types: string[], body: Buffer): Buffer =>
    types.reduceRight((inner, type) => box(type, inner), body);
  /** One chunk offset (or a 64-bit one) to the first byte of `mdat`'s body. */
  const index = (offset: number, type: 'stco' | 'co64') => {
    const table = Buffer.alloc(type === 'stco' ? 12 : 16);
    table.writeUInt32BE(1, 4);
    if (type === 'stco') table.writeUInt32BE(offset, 8);
    else table.writeBigUInt64BE(BigInt(offset), 8);
    return nest(['moov', 'trak', 'mdia', 'minf', 'stbl', type], table);
  };
  const ftyp = box('ftyp', Buffer.from('M4A '));

  it.each(['stco', 'co64'] as const)(
    'moves the index before the sound and keeps its %s offsets on the sound',
    (type) => {
      const file = Buffer.concat([
        ftyp,
        box('mdat', Buffer.from('SOUND')),
        index(ftyp.length + 8, type),
      ]);
      const moved = indexFirst(file);
      const at = moved.indexOf(type) + 12;
      const offset =
        type === 'stco'
          ? moved.readUInt32BE(at)
          : Number(moved.readBigUInt64BE(at));
      expect(moved.toString('latin1', offset, offset + 5)).toBe('SOUND');
      expect(moved.indexOf('moov')).toBeLessThan(moved.indexOf('mdat'));
      expect(moved).toHaveLength(file.length);
    },
  );

  it('leaves a file alone when the index is first, missing, or cut short', () => {
    const sound = box('mdat', Buffer.from('SOUND'));
    const ready = Buffer.concat([ftyp, index(0, 'stco'), sound]);
    expect(indexFirst(ready)).toBe(ready);
    const none = Buffer.concat([ftyp, sound]);
    expect(indexFirst(none)).toBe(none);
    const cut = Buffer.concat([ftyp, sound, index(0, 'stco')]).subarray(0, -6);
    expect(() => indexFirst(cut)).not.toThrow();
    const deep = nest(Array<string>(20_000).fill('trak'), Buffer.alloc(0));
    const file = Buffer.concat([ftyp, sound, box('moov', deep)]);
    expect(() => indexFirst(file)).not.toThrow();
  });
});

describe('decodeAudio', () => {
  let dir: string;
  /** Stands in for ffmpeg, which CI does not have. */
  const script = (body: string): string => {
    const path = join(dir, `fake-${Math.random().toString(36).slice(2)}`);
    writeFileSync(path, `#!/bin/sh\n${body}\n`);
    chmodSync(path, 0o755);
    return path;
  };
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'hsk-decode-'));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('reads the 16-bit samples ffmpeg writes', async () => {
    const samples = await decodeAudio(
      wav([0.5, -1, 0]),
      script('exec tail -c +45'),
    );
    expect(samples).toHaveLength(3);
    expect(samples[0]).toBeCloseTo(0.5, 3);
    expect(samples[1]).toBeCloseTo(-1, 3);
  });

  it('names the format itself, and gives ffmpeg pipes only and no secrets', async () => {
    process.env.DECODE_SPEC_SECRET = 'x';
    const report = script(
      'cat >/dev/null; printf "%s %s" "$*" "$DECODE_SPEC_SECRET"',
    );
    const bytes = await decodeAudio(wav([0]), report);
    delete process.env.DECODE_SPEC_SECRET;
    const said = Buffer.from(
      Int16Array.from(bytes, (v) => Math.round(v * 32768)).buffer,
    ).toString();
    expect(said).toContain('-protocol_whitelist pipe -f wav -i pipe:0');
    expect(said).not.toMatch(/ x$/u);
  });

  it.each([
    ['an unknown format', 'true', Buffer.from('#EXTM3U\n.....'), 415, 'PRONUNCIATION_AUDIO_UNSUPPORTED'], // prettier-ignore
    ['a broken file', 'exit 1', wav([0]), 422, 'PRONUNCIATION_AUDIO_UNREADABLE'], // prettier-ignore
    ['a file that crashes ffmpeg', 'kill -SEGV $$', wav([0]), 422, 'PRONUNCIATION_AUDIO_UNREADABLE'], // prettier-ignore
    ['a file without sound', 'exit 0', wav([0]), 422, 'PRONUNCIATION_AUDIO_UNREADABLE'], // prettier-ignore
    ['more than 5 seconds', 'exec head -c 160002 /dev/zero', wav([0]), 422, 'PRONUNCIATION_AUDIO_TOO_LONG'], // prettier-ignore
    ['output without end', 'exec cat /dev/zero', wav([0]), 422, 'PRONUNCIATION_AUDIO_TOO_LONG'], // prettier-ignore
  ])('refuses %s', async (_name, body, file, status, code) => {
    await expect(decodeAudio(file, script(body))).rejects.toMatchObject(
      coded(code, status),
    );
  });

  // macOS has no such limit; CI runs on Linux.
  const onLinux = process.platform === 'linux' ? it : it.skip;
  onLinux('gives ffmpeg little memory', async () => {
    const body = '[ "$(ulimit -v)" = 262144 ] && exec head -c 4 /dev/zero';
    await expect(decodeAudio(wav([0]), script(body))).resolves.toHaveLength(2);
  });

  it('kills an ffmpeg that does not finish', async () => {
    await expect(
      decodeAudio(wav([0]), script('exec sleep 30'), 100),
    ).rejects.toMatchObject(coded('PRONUNCIATION_TIMEOUT', 503));
  });

  it('is unavailable without ffmpeg', async () => {
    await expect(
      decodeAudio(wav([0]), join(dir, 'missing')),
    ).rejects.toMatchObject(coded('PRONUNCIATION_UNAVAILABLE', 503));
  });

  const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
  /** Needs the real ffmpeg: runs on a dev machine, skipped in CI, which has none. */
  const withFfmpeg = hasFfmpeg ? it : it.skip;

  withFfmpeg.each([
    ['webm', '-c:a libopus -f webm'],
    ['m4a, index last', '-ac 2 -c:a aac -b:a 256k -f ipod'],
    ['fragmented mp4', '-c:a aac -movflags frag_keyframe+empty_moov -f mp4'],
    ['wav', '-ar 44100 -f wav'],
  ])('decodes a 4 second %s', async (_name, args) => {
    const out = join(dir, 'clip');
    spawnSync('ffmpeg', ['-y', '-i', 'pipe:0', ...args.split(' '), out], {
      input: wav(sine(4)),
    });
    const samples = await decodeAudio(readFileSync(out));
    expect(samples.length / 16000).toBeCloseTo(4, 0);
    expect(Math.max(...samples.subarray(8000, 9000))).toBeGreaterThan(0.3);
  });

  // A NaN sample makes the native aligner abort the whole process.
  withFfmpeg('turns the NaN samples of a float WAV into numbers', async () => {
    const samples = await decodeAudio(wav([NaN, Infinity, 0.5, NaN], 32));
    expect(samples.every((v) => Math.abs(v) <= 1)).toBe(true);
  });
});
