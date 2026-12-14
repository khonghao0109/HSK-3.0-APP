import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  Equals,
  IsDefined,
  IsHash,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

import { JSON_OBJECT_SCHEMA } from '../../../common/openapi/json-schemas';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import type { MeaningBatch } from '../../content-hsk1/meaning-batch';

export const MEANING_BATCH_MAX_ENTRIES = 200;

/** Trạng thái lọc danh sách: job CMS (`ImportJobStatus`) và lô CLI (`approved`). */
export const MEANING_BATCH_LIST_STATUSES = [
  'ready',
  'failed',
  'completed',
  'cancelled',
  'rolled_back',
  'approved',
] as const;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const hasStrings = (value: unknown, keys: string[]) =>
  isObject(value) && keys.every((key) => typeof value[key] === 'string');

const isArrayOf = (value: unknown, check: (item: unknown) => boolean) =>
  Array.isArray(value) && value.every(check);

/**
 * Shape tối thiểu để `validateMeaningBatch` chạy không ném lỗi; luật nội dung
 * (pinyin, từ HSK1, câu ví dụ…) vẫn do validator của CLI quyết định.
 */
export function isMeaningBatchShape(value: unknown): value is MeaningBatch {
  return (
    isObject(value) &&
    typeof value.batchId === 'string' &&
    isArrayOf(value.lessons, Number.isInteger) &&
    hasStrings(value.dataSource, [
      'code',
      'name',
      'version',
      'license',
      'attribution',
      'notes',
    ]) &&
    isArrayOf(value.properNames, (n) =>
      hasStrings(n, ['hanzi', 'pinyin', 'note']),
    ) &&
    Array.isArray(value.entries) &&
    value.entries.length >= 1 &&
    value.entries.length <= MEANING_BATCH_MAX_ENTRIES &&
    value.entries.every(
      (entry: unknown) =>
        hasStrings(entry, ['hanzi', 'pinyin', 'partOfSpeech', 'meaningVi']) &&
        isArrayOf((entry as Record<string, unknown>).examples, (e) =>
          hasStrings(e, ['hanzi', 'pinyin', 'translationVi']),
        ),
    )
  );
}

@ValidatorConstraint({ name: 'meaningBatchShape', async: false })
class MeaningBatchShape implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return isMeaningBatchShape(value);
  }

  defaultMessage(): string {
    return `batch must follow the meaning batch v1 shape with 1..${MEANING_BATCH_MAX_ENTRIES} entries`;
  }
}

export class UploadMeaningBatchDto {
  @Transform(trim)
  @IsString()
  @Length(1, 255)
  fileName!: string;

  /** File `batch-NN.json` như CLI; `review` bị bỏ qua (luôn `pending`). */
  @ApiProperty(JSON_OBJECT_SCHEMA)
  @IsDefined()
  @Validate(MeaningBatchShape)
  batch!: MeaningBatch;
}

export class AdminMeaningBatchesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(MEANING_BATCH_LIST_STATUSES)
  status?: (typeof MEANING_BATCH_LIST_STATUSES)[number];
}

export class ApproveMeaningBatchDto {
  @IsHash('sha256')
  contentSha256!: string;

  @ApiProperty({ enum: [true] })
  @Equals(true)
  confirmed!: true;
}

export class RejectMeaningBatchDto {
  @Transform(trim)
  @IsString()
  @Length(3, 500)
  note!: string;
}

export class RollbackMeaningBatchDto {
  /** Chỉ lô nghĩa M1.2a; không bao giờ là CC-CEDICT hay nguồn khác. */
  @IsString()
  @Matches(/^HSK30_VI_HSK1_B\d{2}$/u)
  dataSourceCode!: string;

  @Transform(trim)
  @IsString()
  @Length(3, 500)
  reason!: string;
}
