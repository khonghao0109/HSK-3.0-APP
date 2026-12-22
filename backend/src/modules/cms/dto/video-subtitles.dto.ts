import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateBy,
  ValidateNested,
} from 'class-validator';

import { VIDEO_SRT_MAX_BYTES } from '../video/srt-parser';
import {
  VIDEO_SUBTITLE_HANZI_MAX_LENGTH,
  VIDEO_SUBTITLE_MAX_LINES,
  VIDEO_SUBTITLE_MAX_MS,
  VIDEO_SUBTITLE_TEXT_MAX_LENGTH,
} from '../video/subtitle-lines';
import { YOUTUBE_URL_MAX_LENGTH } from '../video/youtube-url';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
// Optional text: blank becomes null so "" and a missing field mean the same.
const trimToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

/**
 * UTF-8 byte length within [min, max], counted by `Buffer.byteLength`.
 * class-validator's `IsByteLength` calls `encodeURI`, which throws (500) on a
 * lone surrogate; this rejects malformed UTF-16 as a validation error. Keeps
 * the `isByteLength` code documented in api.md A.8c.
 */
function IsUtf8ByteLength(min: number, max: number): PropertyDecorator {
  return ValidateBy({
    name: 'isByteLength',
    validator: {
      validate: (value: unknown) => {
        if (typeof value !== 'string' || /\p{Cs}/u.test(value)) return false;
        const bytes = Buffer.byteLength(value, 'utf8');
        return bytes >= min && bytes <= max;
      },
      defaultMessage: () =>
        `$property must be well-formed text of ${min}-${max} UTF-8 bytes`,
    },
  });
}

export class ParseVideoSubtitlesDto {
  /** SRT text pasted in the editor; at most 90 000 UTF-8 bytes (Q425). */
  @IsString()
  @IsUtf8ByteLength(1, VIDEO_SRT_MAX_BYTES)
  srt!: string;
}

export class DraftVideoSubtitlesDto {
  /** Same forms as `CreateVideoDto.youtubeUrl`; only the id is used. */
  @IsString()
  @Length(1, YOUTUBE_URL_MAX_LENGTH)
  youtubeUrl!: string;
}

export class VideoSubtitleLineInputDto {
  @IsInt()
  @Min(0)
  @Max(VIDEO_SUBTITLE_MAX_MS)
  startMs!: number;

  @IsInt()
  @Min(0)
  @Max(VIDEO_SUBTITLE_MAX_MS)
  endMs!: number;

  @Transform(trim)
  @IsString()
  @Length(1, VIDEO_SUBTITLE_HANZI_MAX_LENGTH)
  hanzi!: string;

  @ApiProperty({ type: String, nullable: true, required: false })
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(VIDEO_SUBTITLE_TEXT_MAX_LENGTH)
  pinyin?: string | null;

  @ApiProperty({ type: String, nullable: true, required: false })
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(VIDEO_SUBTITLE_TEXT_MAX_LENGTH)
  meaningVi?: string | null;
}

export class PreviewVideoSubtitlesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(VIDEO_SUBTITLE_MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => VideoSubtitleLineInputDto)
  lines!: VideoSubtitleLineInputDto[];
}

export class VideoSubtitleLineDto {
  /** 1-based position in the submitted order. */
  lineIndex!: number;
  startMs!: number;
  endMs!: number;
  hanzi!: string;

  @ApiProperty({ type: String, nullable: true })
  pinyin!: string | null;

  @ApiProperty({ type: String, nullable: true })
  meaningVi!: string | null;
}

export class VideoSegmentedWordDto {
  hanzi!: string;

  @ApiProperty({ type: Number, nullable: true })
  wordId!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  levelId!: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    enum: ['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6', 'HSK7_9'],
  })
  levelCode!: string | null;

  /** Suggested from the dictionary word; null when the word is not linked. */
  @ApiProperty({ type: String, nullable: true })
  pinyin!: string | null;

  @ApiProperty({ type: String, nullable: true })
  meaningVi!: string | null;

  occurrences!: number;

  /** `linked` = has an HSK level ("Đã gắn"); `pending` = "Chờ gắn". */
  @ApiProperty({ enum: ['linked', 'pending'] })
  status!: 'linked' | 'pending';
}

export class VideoSubtitlesResultDto {
  @ApiProperty({ type: [VideoSubtitleLineDto] })
  lines!: VideoSubtitleLineDto[];

  @ApiProperty({ type: [VideoSegmentedWordDto] })
  words!: VideoSegmentedWordDto[];

  /** `endMs` of the last line (Q424: "thời lượng phụ đề"). */
  subtitleDurationMs!: number;
}

export class VideoSubtitleIssueDto {
  /** 1-based line; null when the issue belongs to no single line. */
  @ApiProperty({ type: Number, nullable: true })
  line!: number | null;

  /** Same codes as `VIDEO_SUBTITLES_INVALID` (api.md A.8c). */
  code!: string;
}

/** M3.8d: a draft keeps the lines that break a rule, so none gets lost. */
export class VideoSubtitlesDraftDto extends VideoSubtitlesResultDto {
  @ApiProperty({ type: [VideoSubtitleIssueDto] })
  issues!: VideoSubtitleIssueDto[];
}
