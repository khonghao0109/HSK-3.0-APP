import {
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PUBLIC_CONTENT_WHERE } from '../../common/policies/lesson-readiness.policy';
import { PrismaService } from '../../prisma/prisma.service';
import { toneMarkedPinyin } from '../content-pilot/pilot-content.validator';
import { ALIGN_RATE } from './aligner';
import { AlignerSource } from './aligner-source';
import { decodeAudio, unavailable } from './decode-audio';
import { expectedTones } from './expected-tones';
import type { PronunciationAssessmentDto } from './pronunciation.dto';
import { scoreTones } from './tone-scorer';

/** Q505: longer words are not scored. */
const MAX_SYLLABLES = 2;
/** Clips scored at once in one process; the demo machine has 2 CPUs. */
export const MAX_RUNNING = 2;

@Injectable()
export class PronunciationService {
  private readonly logger = new Logger(PronunciationService.name);
  private running = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly aligners: AlignerSource,
  ) {}

  /** Scores the tones of one published word. The recording (Q500) and the result are not stored. */
  async assess(
    wordId: number,
    audio: Buffer,
  ): Promise<PronunciationAssessmentDto> {
    const word = await this.prisma.word.findFirst({
      where: { id: wordId, ...PUBLIC_CONTENT_WHERE },
      select: { hanzi: true, pinyin: true, pinyinTone: true },
    });
    if (word === null)
      throw new NotFoundException({
        code: 'WORD_NOT_FOUND',
        message: 'Word not found.',
      });
    const { hanzi } = word;
    // Dictionary words keep their tones only in `pinyinTone` (`dian3 r5`); `pinyin` is toneless.
    const pinyin = (word.pinyinTone ?? word.pinyin).replace(/ r5/gu, 'r');
    const tones = expectedTones(hanzi, pinyin);
    const toneless = !word.pinyinTone && tones?.every((t) => t.tone === 5);
    if (tones === null || toneless)
      throw new UnprocessableEntityException({
        code: 'PRONUNCIATION_WORD_UNSUPPORTED',
        message: 'The pinyin of this word cannot be scored.',
      });
    if (tones.length > MAX_SYLLABLES)
      throw new UnprocessableEntityException({
        code: 'PRONUNCIATION_TOO_LONG',
        message: `Only words of up to ${MAX_SYLLABLES} syllables are scored.`,
      });
    if (this.running >= MAX_RUNNING)
      throw new ServiceUnavailableException({
        code: 'PRONUNCIATION_BUSY',
        message: 'Too many recordings are being scored. Try again shortly.',
      });
    this.running += 1;
    try {
      const started = performance.now();
      const samples = await decodeAudio(audio);
      const scored = await scoreTones(await this.aligner(), {
        samples,
        hanzi,
        pinyin,
      });
      const chars = [...hanzi].filter((c) => /\p{Script=Han}/u.test(c));
      const syllables = tones.map((tone, i) => ({
        hanzi: chars.slice(tone.index, tones[i + 1]?.index).join(''),
        pinyin: toneMarkedPinyin(`${tone.base}${tone.tone}`),
        expectedTone: tone.spoken,
        acceptedTones: tone.accepted,
        heardTone: scored?.[i].heard ?? null,
        verdict: scored?.[i].verdict ?? ('uncertain' as const),
        initialFinal: 'not_scored' as const,
      }));
      this.logger.log(
        `scored seconds=${(samples.length / ALIGN_RATE).toFixed(1)} ms=${Math.round(performance.now() - started)} verdicts=${syllables.map(({ verdict }) => verdict).join(',')}`,
      );
      return { wordId, experimental: true, syllables };
    } finally {
      this.running -= 1;
    }
  }

  private async aligner() {
    try {
      return await this.aligners.get();
    } catch (error) {
      this.logger.error(
        `The alignment model cannot be loaded: ${String(error)}`,
      );
      throw unavailable();
    }
  }
}
