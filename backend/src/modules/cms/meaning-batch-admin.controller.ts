import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import { Request } from 'express';

import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { OPENAPI_BEARER_AUTH } from '../../common/openapi/openapi.constants';
import { correlationId } from '../../common/utils/request-correlation';

import { CmsActor } from './cms-workflow';
import {
  AdminMeaningBatchesQueryDto,
  ApproveMeaningBatchDto,
  RejectMeaningBatchDto,
  RollbackMeaningBatchDto,
  UploadMeaningBatchDto,
} from './dto/meaning-batch-admin.dto';
import { MeaningBatchAdminService } from './meaning-batch-admin.service';
import { ParsePositiveIntPipe } from './pipes/parse-positive-int.pipe';

type AuthenticatedRequest = Request & { user: CmsActor };

/** M1.2a (Q460): duyệt lô nghĩa tiếng Việt theo lô, cùng luật với CLI. */
@Controller('admin/cms')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@ApiBearerAuth(OPENAPI_BEARER_AUTH)
export class MeaningBatchAdminController {
  constructor(private readonly batches: MeaningBatchAdminService) {}

  @Get('meaning-batches')
  list(
    @Req() request: AuthenticatedRequest,
    @Query() query: AdminMeaningBatchesQueryDto,
  ) {
    return this.batches.list(request.user, query);
  }

  @Post('meaning-batches')
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Replaying a key with the same upload returns the original batch.',
  })
  upload(
    @Req() request: AuthenticatedRequest,
    @Body() dto: UploadMeaningBatchDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.batches.upload(request.user, dto, idempotencyKey, {
      correlationId: correlationId(requestId),
    });
  }

  @Post('meaning-batches/rollback')
  rollback(
    @Req() request: AuthenticatedRequest,
    @Body() dto: RollbackMeaningBatchDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.batches.rollback(request.user, dto, {
      correlationId: correlationId(requestId),
    });
  }

  @Get('meaning-batches/:id')
  detail(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParsePositiveIntPipe) id: number,
  ) {
    return this.batches.detail(request.user, id);
  }

  @Post('meaning-batches/:id/approve')
  approve(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParsePositiveIntPipe) id: number,
    @Body() dto: ApproveMeaningBatchDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.batches.approve(request.user, id, dto, {
      correlationId: correlationId(requestId),
    });
  }

  @Post('meaning-batches/:id/reject')
  reject(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParsePositiveIntPipe) id: number,
    @Body() dto: RejectMeaningBatchDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.batches.reject(request.user, id, dto, {
      correlationId: correlationId(requestId),
    });
  }
}
