import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsPositive, Max } from 'class-validator';
import { POSTGRESQL_INT4_MAX } from '../../common/constants/database.constants';
import type { SyllableVerdict } from './tone-scorer';

export class PronunciationAssessmentBodyDto {
  @IsInt()
  @IsPositive()
  @Max(POSTGRESQL_INT4_MAX)
  wordId!: number;
}

export class PronunciationSyllableDto {
  /** A 儿 that only colours the syllable is part of it. */
  hanzi!: string;

  /** As written in the dictionary. */
  pinyin!: string;

  /** The tone to say after sandhi; 5 is neutral. */
  expectedTone!: number;

  /** Every tone that counts as right, the written one first. */
  acceptedTones!: number[];

  /** The tone nearest to what was said; null when it cannot be told. */
  @ApiProperty({ type: Number, nullable: true })
  heardTone!: number | null;

  /** `close`: tones 2 and 3 said for each other (Q505). */
  @ApiProperty({ enum: ['correct', 'close', 'wrong', 'uncertain'] })
  verdict!: SyllableVerdict;

  @ApiProperty({ enum: ['not_scored'] })
  initialFinal!: 'not_scored';
}

export class PronunciationAssessmentDto {
  wordId!: number;

  /** Always true: the scoring is labelled as a trial (Q505). */
  experimental!: boolean;

  syllables!: PronunciationSyllableDto[];
}
