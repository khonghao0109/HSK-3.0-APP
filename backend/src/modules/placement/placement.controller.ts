import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import type { ApiSuccessResponse } from '../../common/interfaces/api-response.interface';
import { ApiEnvelope } from '../../common/openapi/api-envelope.decorator';
import { OPENAPI_BEARER_AUTH } from '../../common/openapi/openapi.constants';
import { ParsePositiveSafeIntegerPipe } from '../../common/pipes/parse-positive-safe-integer.pipe';
import {
  AnswerPlacementDto,
  ApplyPlacementDto,
  StartPlacementDto,
} from './dto/placement-request.dto';
import {
  PlacementAbandonViewDto,
  PlacementAnswerViewDto,
  PlacementApplyViewDto,
  PlacementResultViewDto,
  PlacementReviewViewDto,
  PlacementViewDto,
} from './dto/placement-response.dto';
import { PlacementFeatureGuard } from './placement-feature.guard';
import { PlacementService } from './placement.service';

type AuthenticatedRequest = Request & {
  user: { id: number; email: string; role: string };
};

/** §4.6 rate limits; writes are raised under NODE_ENV=test like the exam routes. */
export const PLACEMENT_START_LIMIT_PER_HOUR = 10;
export const PLACEMENT_ANSWER_LIMIT_PER_MINUTE = 60;
export const PLACEMENT_READ_LIMIT_PER_MINUTE = 60;
export const PLACEMENT_APPLY_LIMIT_PER_HOUR = 10;

function testAwareLimit(limit: number): number {
  return process.env.NODE_ENV === 'test' ? 1_000 : limit;
}

export const placementStartLimit = () =>
  testAwareLimit(PLACEMENT_START_LIMIT_PER_HOUR);
export const placementAnswerLimit = () =>
  testAwareLimit(PLACEMENT_ANSWER_LIMIT_PER_MINUTE);
export const placementReadLimit = () => PLACEMENT_READ_LIMIT_PER_MINUTE;
export const placementApplyLimit = () =>
  testAwareLimit(PLACEMENT_APPLY_LIMIT_PER_HOUR);

/**
 * M2.3a Pha A, A.6b learner placement (docs/product/placement-spec.md §4).
 * Feature flag first, then JWT; every route is owner-only and `no-store`.
 */
@Controller('onboarding/placements')
@UseGuards(PlacementFeatureGuard, JwtAuthGuard)
@ApiBearerAuth(OPENAPI_BEARER_AUTH)
export class PlacementController {
  constructor(private readonly placement: PlacementService) {}

  @Post()
  @Throttle({ default: { limit: placementStartLimit, ttl: 3_600_000 } })
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope(PlacementViewDto)
  @ApiResponse({
    status: HttpStatus.OK,
    description:
      'The live attempt of this learner, or a replay of the same key.',
  })
  async start(
    @Req() request: AuthenticatedRequest,
    @Body() dto: StartPlacementDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ApiSuccessResponse<PlacementViewDto>> {
    const result = await this.placement.start(
      request.user.id,
      dto.idempotencyKey,
    );
    response.status(result.created ? 201 : 200);
    return { success: true, data: result.data };
  }

  /** The live attempt, or `data: null` when there is none (or it expired). */
  @Get('current')
  @Throttle({ default: { limit: placementReadLimit, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope(PlacementViewDto)
  async current(
    @Req() request: AuthenticatedRequest,
  ): Promise<ApiSuccessResponse<PlacementViewDto | null>> {
    return {
      success: true,
      data: await this.placement.current(request.user.id),
    };
  }

  @Post(':id/answers')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: placementAnswerLimit, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope(PlacementAnswerViewDto)
  async answer(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParsePositiveSafeIntegerPipe) id: number,
    @Body() dto: AnswerPlacementDto,
  ): Promise<ApiSuccessResponse<PlacementAnswerViewDto>> {
    return {
      success: true,
      data: await this.placement.answer(request.user.id, id, dto),
    };
  }

  @Post(':id/abandon')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: placementAnswerLimit, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope(PlacementAbandonViewDto)
  async abandon(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParsePositiveSafeIntegerPipe) id: number,
  ): Promise<ApiSuccessResponse<PlacementAbandonViewDto>> {
    return {
      success: true,
      data: await this.placement.abandon(request.user.id, id),
    };
  }

  /** §4.4: the newest `completed` attempt, or `data: null`. */
  @Get('latest-result')
  @Throttle({ default: { limit: placementReadLimit, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope(PlacementResultViewDto)
  async latestResult(
    @Req() request: AuthenticatedRequest,
  ): Promise<ApiSuccessResponse<PlacementResultViewDto | null>> {
    return {
      success: true,
      data: await this.placement.latestResult(request.user.id),
    };
  }

  @Get(':id/result')
  @Throttle({ default: { limit: placementReadLimit, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope(PlacementResultViewDto)
  async result(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParsePositiveSafeIntegerPipe) id: number,
  ): Promise<ApiSuccessResponse<PlacementResultViewDto>> {
    return {
      success: true,
      data: await this.placement.result(request.user.id, id),
    };
  }

  /** Q378: each question with the learner's answer and the key; `completed` only. */
  @Get(':id/review')
  @Throttle({ default: { limit: placementReadLimit, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope(PlacementReviewViewDto)
  async review(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParsePositiveSafeIntegerPipe) id: number,
  ): Promise<ApiSuccessResponse<PlacementReviewViewDto>> {
    return {
      success: true,
      data: await this.placement.review(request.user.id, id),
    };
  }

  /** §4.5 (#13): new goal and learning plan from the result; replay → same body. */
  @Post(':id/apply')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: placementApplyLimit, ttl: 3_600_000 } })
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope(PlacementApplyViewDto)
  async apply(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParsePositiveSafeIntegerPipe) id: number,
    @Body() dto: ApplyPlacementDto,
  ): Promise<ApiSuccessResponse<PlacementApplyViewDto>> {
    return {
      success: true,
      data: await this.placement.apply(request.user.id, id, dto),
    };
  }
}
