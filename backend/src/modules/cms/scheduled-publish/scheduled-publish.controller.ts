import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { Request } from 'express';

import { Roles } from '../../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { OPENAPI_BEARER_AUTH } from '../../../common/openapi/openapi.constants';
import { correlationId } from '../../../common/utils/request-correlation';
import { CmsActor } from '../cms-workflow';
import { ParsePositiveIntPipe } from '../pipes/parse-positive-int.pipe';
import {
  CreateScheduledPublishDto,
  RescheduleScheduledPublishDto,
  ScheduledPublishQueryDto,
} from './scheduled-publish.dto';
import { ScheduledPublishService } from './scheduled-publish.service';

type AuthenticatedRequest = Request & { user: CmsActor };

/** M5.4: hẹn giờ xuất bản; job worker gọi lại đúng hàm publish hiện có. */
@Controller('admin/cms/scheduled-publishes')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@ApiBearerAuth(OPENAPI_BEARER_AUTH)
export class ScheduledPublishController {
  constructor(private readonly schedules: ScheduledPublishService) {}

  @Get()
  list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ScheduledPublishQueryDto,
  ) {
    return this.schedules.list(request.user, query);
  }

  @Post()
  create(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateScheduledPublishDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.schedules.create(request.user, dto, {
      correlationId: correlationId(requestId),
    });
  }

  @Patch(':id')
  reschedule(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParsePositiveIntPipe) id: number,
    @Body() dto: RescheduleScheduledPublishDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.schedules.reschedule(request.user, id, dto, {
      correlationId: correlationId(requestId),
    });
  }

  @Post(':id/cancel')
  cancel(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParsePositiveIntPipe) id: number,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.schedules.cancel(request.user, id, {
      correlationId: correlationId(requestId),
    });
  }
}
