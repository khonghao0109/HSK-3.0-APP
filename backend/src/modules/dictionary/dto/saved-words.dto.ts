import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import {
  EXAM_LEVEL_CODES,
  type ExamLevelCode,
} from '../../exam/exam-list.model';
import { DictionaryWordAudioDto } from './dictionary-word-response.dto';

/** Q481: query of `GET /dictionary/saved-words` (Sổ từ). */
export class SavedWordsQueryDto extends PaginationQueryDto {
  // Redeclared whole: a subclass's validators replace the inherited ones.
  @ApiPropertyOptional({ type: 'integer', maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit = 20;

  @ApiPropertyOptional({
    enum: EXAM_LEVEL_CODES,
    description:
      'Code of the first public Level of the word; omit for every level.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsIn(EXAM_LEVEL_CODES)
  levelCode?: ExamLevelCode;

  @ApiPropertyOptional({
    description:
      'Hanzi substring, pinyin with or without tones, or a Vietnamese/English meaning; read like `GET /dictionary?query=`. A query search would reject filters nothing.',
  })
  @IsOptional()
  @IsString()
  q?: string;
}

/** One saved public word, newest save first. */
export class SavedWordDto {
  wordId!: number;
  hanzi!: string;
  pinyin!: string;
  /** First non-blank Vietnamese meaning by `meaningOrder`. */
  meaningVi!: string | null;
  /** Code of the first public Level by `orderIndex`. */
  levelCode!: string | null;
  audio!: DictionaryWordAudioDto | null;
  savedAt!: Date;
}
