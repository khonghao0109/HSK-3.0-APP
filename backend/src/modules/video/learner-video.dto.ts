import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

import { POSTGRESQL_INT4_MAX } from '../../common/constants/database.constants';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export class LearnerVideosQueryDto extends PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(POSTGRESQL_INT4_MAX)
  levelId?: number;
}

export class LearnerVideoLevelDto {
  id!: number;
  @ApiProperty({
    enum: ['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6', 'HSK7_9'],
  })
  code!: string;
  name!: string;
}

export class LearnerVideoDto {
  id!: number;
  title!: string;
  @ApiProperty({ type: String, nullable: true })
  channel!: string | null;
  @ApiProperty({ type: String, nullable: true })
  description!: string | null;
  /** Embed or thumbnail URLs are built by the client; the backend never calls YouTube. */
  youtubeVideoId!: string;
  level!: LearnerVideoLevelDto;
  /** `endMs` of the last subtitle line (Q424); null without lines. No view count. */
  @ApiProperty({ type: Number, nullable: true })
  subtitleDurationMs!: number | null;
  lineCount!: number;
}

export class LearnerVideoLineDto {
  startMs!: number;
  endMs!: number;
  hanzi!: string;
  @ApiProperty({ type: String, nullable: true })
  pinyin!: string | null;
  @ApiProperty({ type: String, nullable: true })
  meaningVi!: string | null;
}

/** Id, level, pinyin and meaning only for a public dictionary word; otherwise just the text. */
export class LearnerVideoWordDto {
  hanzi!: string;
  @ApiProperty({ type: Number, nullable: true })
  wordId!: number | null;
  @ApiProperty({ type: String, nullable: true })
  levelCode!: string | null;
  @ApiProperty({ type: String, nullable: true })
  pinyin!: string | null;
  @ApiProperty({ type: String, nullable: true })
  meaningVi!: string | null;
  occurrences!: number;
  /** The reader saved this public Word for review (Q473); false without `wordId`. */
  saved!: boolean;
}

export class LearnerVideoDetailDto extends LearnerVideoDto {
  @ApiProperty({ type: [LearnerVideoLineDto] })
  lines!: LearnerVideoLineDto[];
  @ApiProperty({ type: [LearnerVideoWordDto] })
  words!: LearnerVideoWordDto[];
}
