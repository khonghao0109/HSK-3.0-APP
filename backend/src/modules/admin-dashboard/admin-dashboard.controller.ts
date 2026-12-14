import { Controller, Get, Header, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import type { Request } from 'express';

import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ApiEnvelope } from '../../common/openapi/api-envelope.decorator';
import { OPENAPI_BEARER_AUTH } from '../../common/openapi/openapi.constants';
import type { CmsActor } from '../cms/cms-workflow';

import { AdminDashboardService } from './admin-dashboard.service';
import { AdminDashboardQueryDto } from './dto/admin-dashboard-query.dto';
import { AdminDashboardDto } from './dto/admin-dashboard-response.dto';

type AuthenticatedRequest = Request & { user: CmsActor };

/** M5.5 (Q495): số liệu trang Tổng quan của admin. */
@Controller('admin/dashboard')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@ApiBearerAuth(OPENAPI_BEARER_AUTH)
export class AdminDashboardController {
  constructor(private readonly dashboard: AdminDashboardService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope(AdminDashboardDto)
  get(
    @Req() request: AuthenticatedRequest,
    @Query() query: AdminDashboardQueryDto,
  ) {
    return this.dashboard.get(request.user, query);
  }
}
