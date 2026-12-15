import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiExtension } from '@nestjs/swagger';
import type { Request } from 'express';

import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ApiEnvelope } from '../../common/openapi/api-envelope.decorator';
import { OPENAPI_BEARER_AUTH } from '../../common/openapi/openapi.constants';
import { ParsePositiveSafeIntegerPipe } from '../../common/pipes/parse-positive-safe-integer.pipe';
import { correlationId } from '../../common/utils/request-correlation';

import { CATEGORIES_BY_TARGET } from './content-report.policy';
import { ContentReportService } from './content-report.service';
import {
  CreateContentReportAppealDto,
  CreateContentReportDto,
} from './dto/content-report-request.dto';
import {
  ContentReportDto,
  CreatedContentReportDto,
} from './dto/content-report-response.dto';

type AuthenticatedRequest = Request & { user: { id: number } };

/** M5.6, M5.7 (Q519): the caller's own content reports and appeals. */
@Controller('content-reports')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth(OPENAPI_BEARER_AUTH)
export class ContentReportController {
  constructor(private readonly reports: ContentReportService) {}

  /** Always `201`, also when it answers the caller's earlier open report. */
  @Post()
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope(CreatedContentReportDto)
  @ApiExtension('x-categories-by-target', CATEGORIES_BY_TARGET)
  create(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateContentReportDto,
  ) {
    return this.reports.create(request.user.id, dto);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope([ContentReportDto], { paginated: true })
  list(
    @Req() request: AuthenticatedRequest,
    @Query() query: PaginationQueryDto,
  ) {
    return this.reports.list(request.user.id, query);
  }

  @Get(':reportId')
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope(ContentReportDto)
  get(
    @Req() request: AuthenticatedRequest,
    @Param('reportId', ParsePositiveSafeIntegerPipe) reportId: number,
  ) {
    return this.reports.get(request.user.id, reportId);
  }

  @Post(':reportId/appeal')
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope(ContentReportDto)
  appeal(
    @Req() request: AuthenticatedRequest,
    @Param('reportId', ParsePositiveSafeIntegerPipe) reportId: number,
    @Body() dto: CreateContentReportAppealDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.reports.appeal(request.user.id, reportId, dto.reason, {
      correlationId: correlationId(requestId),
    });
  }
}
