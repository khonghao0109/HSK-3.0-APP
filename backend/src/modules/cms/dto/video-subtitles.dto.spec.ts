import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import {
  ParseVideoSubtitlesDto,
  PreviewVideoSubtitlesDto,
} from './video-subtitles.dto';

const errorsOf = <T extends object>(type: new () => T, body: unknown) =>
  validateSync(plainToInstance(type, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  }).flatMap((error) => [
    ...Object.keys(error.constraints ?? {}),
    ...(error.children ?? []).flatMap((child) =>
      (child.children ?? []).flatMap((c) => Object.keys(c.constraints ?? {})),
    ),
  ]);

describe('video subtitle DTOs (Q425)', () => {
  it('limits srt to 90 000 UTF-8 bytes, not characters', () => {
    expect(
      errorsOf(ParseVideoSubtitlesDto, { srt: '好'.repeat(30_000) }),
    ).toEqual([]);
    expect(
      errorsOf(ParseVideoSubtitlesDto, { srt: '好'.repeat(30_000) + 'a' }),
    ).toEqual(['isByteLength']);
    expect(errorsOf(ParseVideoSubtitlesDto, { srt: '' })).toEqual([
      'isByteLength',
    ]);
  });

  it('rejects a lone surrogate with a validation error instead of throwing', () => {
    expect(errorsOf(ParseVideoSubtitlesDto, { srt: '\ud800' })).toEqual([
      'isByteLength',
    ]);
    expect(errorsOf(ParseVideoSubtitlesDto, { srt: '好\udc00好' })).toEqual([
      'isByteLength',
    ]);
    // A valid surrogate pair (𠀀, 4 UTF-8 bytes) is fine.
    expect(errorsOf(ParseVideoSubtitlesDto, { srt: '\ud840\udc00' })).toEqual(
      [],
    );
  });

  it('limits manual lines to 400', () => {
    const lines = Array.from({ length: 401 }, (_, i) => ({
      startMs: i * 1000,
      endMs: i * 1000 + 500,
      hanzi: '好',
    }));
    expect(
      errorsOf(PreviewVideoSubtitlesDto, { lines: lines.slice(0, 400) }),
    ).toEqual([]);
    expect(errorsOf(PreviewVideoSubtitlesDto, { lines })).toEqual([
      'arrayMaxSize',
    ]);
  });

  it('rejects a non-integer or negative time and an empty hanzi on a line', () => {
    expect(
      errorsOf(PreviewVideoSubtitlesDto, {
        lines: [{ startMs: 1.5, endMs: -1, hanzi: '  ' }],
      }).sort(),
    ).toEqual(['isInt', 'isLength', 'min']);
  });
});
