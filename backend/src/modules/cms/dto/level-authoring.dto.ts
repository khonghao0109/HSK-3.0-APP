import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';

import { POSTGRESQL_INT4_MAX } from '../../../common/constants/database.constants';

import { CourseMutationGuardDto } from './course-authoring.dto';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** M5.4: only `name` and `orderIndex` are editable; code and bands are fixed. */
export class UpdateLevelDto extends CourseMutationGuardDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  name?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(POSTGRESQL_INT4_MAX)
  orderIndex?: number;
}
