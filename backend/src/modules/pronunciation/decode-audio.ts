import {
  ServiceUnavailableException,
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { spawn } from 'node:child_process';
import { ALIGN_RATE } from './aligner';
import { indexFirst } from './mp4-index';

/** Longest clip scored: a word of one or two syllables, said slowly. */
export const MAX_SECONDS = 5;
const MAX_BYTES = MAX_SECONDS * ALIGN_RATE * 2;
const TIMEOUT_MS = 5_000;
/** KiB of address space: a crafted 4 KB M4A can ask ffmpeg for gigabytes. Linux only; macOS has no such limit. */
const MEMORY_LIMIT = 262_144;
const LAUNCH = `ulimit -v ${MEMORY_LIMIT} 2>/dev/null; exec "$0" "$@"`;

/** The ffmpeg demuxer for a recording, by its first bytes, or null for anything else. */
export function audioFormat(file: Buffer): string | null {
  const text = (from: number, to: number) => file.toString('latin1', from, to);
  if (file.length < 12) return null;
  if (file.readUInt32BE(0) === 0x1a45dfa3) return 'matroska';
  if (text(4, 8) === 'ftyp') return 'mov';
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WAVE') return 'wav';
  if (text(0, 4) === 'OggS') return 'ogg';
  if (file[0] === 0xff && (file[1] & 0xf6) === 0xf0) return 'aac';
  return null;
}

/** A recording to 16 kHz mono samples in [-1, 1] with ffmpeg, through pipes: nothing is written to disk (Q500). */
export async function decodeAudio(
  file: Buffer,
  ffmpeg = 'ffmpeg',
  timeout = TIMEOUT_MS,
): Promise<Float32Array> {
  const format = audioFormat(file);
  if (format === null)
    throw new UnsupportedMediaTypeException({
      code: 'PRONUNCIATION_AUDIO_UNSUPPORTED',
      message: 'Send WebM, Ogg, M4A, AAC or WAV audio.',
    });
  // 16-bit output, not float: a NaN sample in a float WAV makes the native aligner abort the process.
  const args = `-nostdin -v error -protocol_whitelist pipe -f ${format} -i pipe:0 -t ${MAX_SECONDS + 1} -vn -ac 1 -ar ${ALIGN_RATE} -threads 1 -f s16le pipe:1`;
  const bytes = await run(
    ffmpeg,
    args.split(' '),
    format === 'mov' ? indexFirst(file) : file,
    timeout,
  );
  if (bytes.length > MAX_BYTES)
    throw new UnprocessableEntityException({
      code: 'PRONUNCIATION_AUDIO_TOO_LONG',
      message: `The recording is longer than ${MAX_SECONDS} seconds.`,
    });
  const samples = new Float32Array(Math.floor(bytes.length / 2));
  if (samples.length === 0) throw unreadable();
  for (let i = 0; i < samples.length; i += 1)
    samples[i] = bytes.readInt16LE(i * 2) / 32768;
  return samples;
}

function unreadable() {
  return new UnprocessableEntityException({
    code: 'PRONUNCIATION_AUDIO_UNREADABLE',
    message: 'The recording cannot be read.',
  });
}

export function unavailable() {
  return new ServiceUnavailableException({
    code: 'PRONUNCIATION_UNAVAILABLE',
    message: 'Pronunciation scoring is not available.',
  });
}

/** What ffmpeg writes for `input`; stops it at `timeout`, or once there is more than a clip may hold. */
function run(
  ffmpeg: string,
  args: string[],
  input: Buffer,
  timeout: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn('/bin/sh', ['-c', LAUNCH, ffmpeg, ...args], {
      stdio: ['pipe', 'pipe', 'ignore'],
      env: { PATH: process.env.PATH },
      timeout,
      killSignal: 'SIGKILL',
    });
    const chunks: Buffer[] = [];
    let size = 0;
    child.stdout.on('data', (chunk: Buffer) => {
      if (size <= MAX_BYTES) chunks.push(chunk);
      size += chunk.length;
      if (size > MAX_BYTES) child.kill('SIGKILL');
    });
    child.on('error', () => reject(unavailable()));
    // ffmpeg may stop reading early (`-t`, or a broken file): how it ends decides.
    child.stdin.on('error', () => undefined);
    child.on('close', (code, signal) => {
      if (size > MAX_BYTES || code === 0) return resolve(Buffer.concat(chunks));
      // The shell's codes for a program that is missing or cannot be run.
      if (code === 127 || code === 126) return reject(unavailable());
      if (signal !== 'SIGKILL') return reject(unreadable());
      reject(
        new ServiceUnavailableException({
          code: 'PRONUNCIATION_TIMEOUT',
          message: 'The recording took too long to read.',
        }),
      );
    });
    child.stdin.end(input);
  });
}
