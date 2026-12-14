import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDefined,
  IsHash,
  IsInt,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';

import { POSTGRESQL_INT4_MAX } from '../../../common/constants/database.constants';
import { JSON_OBJECT_SCHEMA } from '../../../common/openapi/json-schemas';
import { normalizeLessonExerciseText } from '../../../common/validation/lesson-exercise-authoring.validator';
import { EXERCISE_IMPORT_V1_MAX_ROWS } from '../exercise-import/exercise-import.constants';

/** M5.4 (Q99/Q114): same 150-row cap as the exercise import. */
export class PreviewQuestionImportDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(POSTGRESQL_INT4_MAX)
  dataSourceId!: number;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? normalizeLessonExerciseText(value).trim()
      : value,
  )
  @IsString()
  @Length(1, 255)
  fileName!: string;

  // Each row is `{ sourceKey, ...CreateQuestionRevisionDto }`, validated per row.
  @ApiProperty({
    type: 'array',
    items: JSON_OBJECT_SCHEMA,
    maxItems: EXERCISE_IMPORT_V1_MAX_ROWS,
  })
  @IsDefined()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(EXERCISE_IMPORT_V1_MAX_ROWS)
  @Type(() => Object)
  rows!: unknown[];
}

export class CommitQuestionImportDto extends PreviewQuestionImportDto {
  @IsHash('sha256')
  previewHash!: string;
}
