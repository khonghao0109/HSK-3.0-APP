import { spawn } from 'node:child_process';
import { ALIGN_RATE } from './aligner';

/** Longest clip read; a learner's sentence is shorter. */
const MAX_SECONDS = 15;

/** Any recording to 16 kHz mono samples in [-1, 1] with ffmpeg, through pipes: nothing is written to disk (Q500). */
export function decodeAudio(
  input: Buffer,
  ffmpeg = 'ffmpeg',
): Promise<Float32Array> {
  return new Promise((resolve, reject) => {
    // `-protocol_whitelist pipe`: a crafted playlist cannot make ffmpeg open files or URLs.
    const args = `-v error -protocol_whitelist pipe -i pipe:0 -t ${MAX_SECONDS} -vn -ac 1 -ar ${ALIGN_RATE} -f f32le pipe:1`;
    const child = spawn(ffmpeg, args.split(' '), {
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const chunks: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.on('error', reject);
    // ffmpeg may stop reading early (`-t`, or not audio): its exit code decides.
    child.stdin.on('error', () => undefined);
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error('ffmpeg cannot read the audio'));
      const bytes = Buffer.concat(chunks);
      const samples = new Float32Array(Math.floor(bytes.length / 4));
      for (let i = 0; i < samples.length; i += 1)
        samples[i] = bytes.readFloatLE(i * 4);
      resolve(samples);
    });
    child.stdin.end(input);
  });
}
