import { Controller, Get, Header, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';

import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import type {
  ApiSuccessResponse,
  PaginationMeta,
} from '../../../common/interfaces/api-response.interface';
import { ApiEnvelope } from '../../../common/openapi/api-envelope.decorator';
import { OPENAPI_BEARER_AUTH } from '../../../common/openapi/openapi.constants';
import {
  ListMistakesQueryDto,
  MistakeItemDto,
  MistakeSummaryDto,
  MistakeSummaryQueryDto,
} from './dto/mistakes.dto';
import { MistakesService } from './mistakes.service';

type AuthenticatedRequest = Request & {
  user: { id: number; email: string; role: string };
};

/** Read route, fixed in every environment like `GET /exam/attempts`. */
export const MISTAKES_READ_LIMIT_PER_MINUTE = 60;

export function mistakesReadLimit(): number {
  return MISTAKES_READ_LIMIT_PER_MINUTE;
}

/** M3.6 mistake book (R8, Q453, Q454): JWT-only, `no-store`, own attempts only, read-only. */
@Controller('learning/mistakes')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth(OPENAPI_BEARER_AUTH)
export class MistakesController {
  constructor(private readonly mistakesService: MistakesService) {}

  @Get()
  @Throttle({ default: { limit: mistakesReadLimit, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope([MistakeItemDto], { paginated: true })
  list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListMistakesQueryDto,
  ): Promise<ApiSuccessResponse<MistakeItemDto[], PaginationMeta>> {
    return this.mistakesService.list(request.user.id, query);
  }

  @Get('summary')
  @Throttle({ default: { limit: mistakesReadLimit, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope(MistakeSummaryDto)
  summary(
    @Req() request: AuthenticatedRequest,
    @Query() query: MistakeSummaryQueryDto,
  ): Promise<ApiSuccessResponse<MistakeSummaryDto>> {
    return this.mistakesService.summary(request.user.id, query);
  }
}
