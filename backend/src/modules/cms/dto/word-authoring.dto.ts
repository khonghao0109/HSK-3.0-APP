import { ApiPropertyOptional } from '@nestjs/swagger';
import { ContentStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  Validate,
  ValidateNested,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

import { POSTGRESQL_INT4_MAX } from '../../../common/constants/database.constants';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
/** Optional text: blank becomes `null` (no value). */
const trimOrNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;
const lowerOrNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() || null : value;

export class AdminWordsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ type: 'integer', maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  override limit = 20;

  /** Hanzi (contains), pinyin (prefix, toneless) or a meaning (contains). */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 64)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(POSTGRESQL_INT4_MAX)
  levelId?: number;

  @IsOptional()
  @IsEnum(ContentStatus)
  status?: ContentStatus;

  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  hasMeaningVi?: 'true' | 'false';
}

export class WordMeaningInputDto {
  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @Length(1, 500)
  meaningVi?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @Length(1, 500)
  meaningEn?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @Length(1, 32)
  partOfSpeech?: string | null;
}

@ValidatorConstraint({ name: 'wordMeaningsHaveText', async: false })
class WordMeaningsHaveText implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return (
      Array.isArray(value) &&
      value.every(
        (row: WordMeaningInputDto | null) =>
          typeof row === 'object' &&
          row !== null &&
          Boolean(row.meaningVi || row.meaningEn),
      )
    );
  }

  defaultMessage(): string {
    return 'every meaning needs meaningVi or meaningEn';
  }
}

/** Body of POST words and POST words/:id/revisions; also the snapshot. */
export class WordRevisionDto {
  @Transform(trim)
  @IsString()
  @Length(1, 32)
  hanzi!: string;

  @IsOptional()
  @Transform(trimOrNull)
  @IsString()
  @Length(1, 32)
  traditional?: string | null;

  /** Stored toneless (`normalizePinyin`); tones go in `pinyinTone`. */
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  pinyin!: string;

  /** Numbered pinyin as in CC-CEDICT: `xue2 sheng5`. */
  @IsOptional()
  @Transform(lowerOrNull)
  @IsString()
  @Length(1, 200)
  @Matches(/^[a-zü:]+[1-5]?(?: [a-zü:]+[1-5]?)*$/u)
  pinyinTone?: string | null;

  @IsOptional()
  @Transform(lowerOrNull)
  @IsString()
  @Length(1, 200)
  hanViet?: string | null;

  @IsArray()
  @ArrayMaxSize(20)
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(POSTGRESQL_INT4_MAX, { each: true })
  levelIds!: number[];

  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => WordMeaningInputDto)
  @Validate(WordMeaningsHaveText)
  meanings!: WordMeaningInputDto[];
}
