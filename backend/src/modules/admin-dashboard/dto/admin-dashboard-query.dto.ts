import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';

const DAY = /^\d{4}-\d{2}-\d{2}$/u;

/** Days of Asia/Ho_Chi_Minh, both included; default: the last 30 days. */
export class AdminDashboardQueryDto {
  @ApiPropertyOptional({ format: 'date', example: '2026-12-01' })
  @IsOptional()
  @Matches(DAY)
  from?: string;

  @ApiPropertyOptional({ format: 'date', example: '2026-12-14' })
  @IsOptional()
  @Matches(DAY)
  to?: string;
}
