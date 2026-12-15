import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  Param,
  Patch,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import type { Request } from 'express';

import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ApiEnvelope } from '../../common/openapi/api-envelope.decorator';
import { OPENAPI_BEARER_AUTH } from '../../common/openapi/openapi.constants';
import { ParsePositiveSafeIntegerPipe } from '../../common/pipes/parse-positive-safe-integer.pipe';
import { correlationId } from '../../common/utils/request-correlation';
import type { CmsActor } from '../cms/cms-workflow';

import { AdminContentReportService } from './admin-content-report.service';
import { AdminContentReportsQueryDto } from './dto/admin-content-reports-query.dto';
import { TransitionContentReportDto } from './dto/content-report-request.dto';
import {
  AdminContentReportDetailDto,
  AdminContentReportRowDto,
} from './dto/content-report-response.dto';

type AuthenticatedRequest = Request & { user: CmsActor };

/** M5.6, M5.7 (Q519): queue "Báo lỗi nội dung". One admin role (Q108). */
@Controller('admin/content-reports')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@ApiBearerAuth(OPENAPI_BEARER_AUTH)
export class AdminContentReportController {
  constructor(private readonly reports: AdminContentReportService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope([AdminContentReportRowDto], { paginated: true })
  queue(
    @Req() request: AuthenticatedRequest,
    @Query() query: AdminContentReportsQueryDto,
  ) {
    return this.reports.queue(request.user, query);
  }

  @Get(':reportId')
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope(AdminContentReportDetailDto)
  detail(
    @Req() request: AuthenticatedRequest,
    @Param('reportId', ParsePositiveSafeIntegerPipe) reportId: number,
  ) {
    return this.reports.detail(request.user, reportId);
  }

  @Patch(':reportId/status')
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope(AdminContentReportDetailDto)
  transition(
    @Req() request: AuthenticatedRequest,
    @Param('reportId', ParsePositiveSafeIntegerPipe) reportId: number,
    @Body() dto: TransitionContentReportDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.reports.transition(request.user, reportId, dto, {
      correlationId: correlationId(requestId),
    });
  }

  @Patch(':reportId/appeal/status')
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope(AdminContentReportDetailDto)
  transitionAppeal(
    @Req() request: AuthenticatedRequest,
    @Param('reportId', ParsePositiveSafeIntegerPipe) reportId: number,
    @Body() dto: TransitionContentReportDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.reports.transitionAppeal(request.user, reportId, dto, {
      correlationId: correlationId(requestId),
    });
  }
}
