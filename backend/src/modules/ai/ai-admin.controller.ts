import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Put,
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
import { AiAdminService } from './ai-admin.service';
import {
  AdminAiFeedbackPageDto,
  AiAccessDto,
  AiFeedbackQueryDto,
  AiRuntimeDto,
  SetAiAccessDto,
  SetAiRuntimeDto,
} from './dto/ai-admin.dto';

type AuthenticatedRequest = Request & {
  user: { id: number; email: string; role: string };
};

/** M7.4c3: admin routes of the AI chat; available whatever `AI_CHAT_ENABLED` says. */
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@ApiBearerAuth(OPENAPI_BEARER_AUTH)
export class AiAdminController {
  constructor(private readonly aiAdmin: AiAdminService) {}

  @Get('users/:id/ai-access')
  @ApiEnvelope(AiAccessDto)
  getAccess(
    @Param('id', ParsePositiveSafeIntegerPipe) userId: number,
  ): Promise<AiAccessDto> {
    return this.aiAdmin.getAccess(userId);
  }

  @Put('users/:id/ai-access')
  @ApiEnvelope(AiAccessDto)
  setAccess(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParsePositiveSafeIntegerPipe) userId: number,
    @Body() dto: SetAiAccessDto,
    @Headers('x-request-id') requestId?: string,
  ): Promise<AiAccessDto> {
    return this.aiAdmin.setAccess(request.user, userId, dto, {
      correlationId: correlationId(requestId),
    });
  }

  @Get('ai/runtime')
  @ApiEnvelope(AiRuntimeDto)
  getRuntime(): Promise<AiRuntimeDto> {
    return this.aiAdmin.getRuntime();
  }

  @Put('ai/runtime')
  @ApiEnvelope(AiRuntimeDto)
  setRuntime(
    @Req() request: AuthenticatedRequest,
    @Body() dto: SetAiRuntimeDto,
    @Headers('x-request-id') requestId?: string,
  ): Promise<AiRuntimeDto> {
    return this.aiAdmin.setRuntime(request.user, dto, {
      correlationId: correlationId(requestId),
    });
  }

  @Get('ai/feedback')
  @ApiEnvelope(AdminAiFeedbackPageDto)
  listFeedback(
    @Query() query: AiFeedbackQueryDto,
  ): Promise<AdminAiFeedbackPageDto> {
    return this.aiAdmin.listFeedback(query);
  }
}
