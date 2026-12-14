import { ApiProperty } from '@nestjs/swagger';
import { ContentStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsDefined,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

import { POSTGRESQL_INT4_MAX } from '../../../common/constants/database.constants';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { STORY_CONTENT_BLOCK_SCHEMA } from '../../learning/dto/story-response.dto';
import { storyContentIssue } from '../story-content';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class AdminStoriesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(POSTGRESQL_INT4_MAX)
  levelId?: number;

  @IsOptional()
  @IsEnum(ContentStatus)
  status?: ContentStatus;

  @IsOptional()
  @IsString()
  @Length(1, 200)
  q?: string;
}

@ValidatorConstraint({ name: 'storyContentBlocks', async: false })
class StoryContentBlocks implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return storyContentIssue(value) === null;
  }

  defaultMessage(): string {
    return 'content must be 1..200 text or paragraph blocks (Q458)';
  }
}

/** Body of POST stories and POST stories/:id/revisions; also the snapshot. */
export class StoryRevisionDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(POSTGRESQL_INT4_MAX)
  levelId!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(POSTGRESQL_INT4_MAX)
  lessonId?: number | null;

  @Transform(trim)
  @IsString()
  @Length(1, 200)
  title!: string;

  @Transform(trim)
  @IsString()
  @Length(1, 160)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  orderIndex!: number;

  @ApiProperty({ type: 'array', items: STORY_CONTENT_BLOCK_SCHEMA })
  @IsDefined()
  @Validate(StoryContentBlocks)
  content!: unknown;
}
