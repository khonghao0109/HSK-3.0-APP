import {
  Body,
  Controller,
  Get,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { Request } from 'express';

import { ApiSuccessResponse } from '../../common/interfaces/api-response.interface';
import { ApiEnvelope } from '../../common/openapi/api-envelope.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OPENAPI_BEARER_AUTH } from '../../common/openapi/openapi.constants';

import { CreateGoalDto } from './dto/create-goal.dto';
import { UpdateReminderDto } from './dto/update-reminder.dto';
import { LevelItemDto } from '../learning/dto/level-response.dto';
import { AllowWithoutConsent } from '../legal/allow-without-consent.decorator';
import { OnboardingService } from './onboarding.service';

type AuthenticatedRequest = Request & {
  user: { id: number; email: string; role: string };
};

@Controller('onboarding')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth(OPENAPI_BEARER_AUTH)
export class OnboardingController {
  constructor(private readonly onboardingService: OnboardingService) {}

  @Get('status')
  getStatus(@Req() request: AuthenticatedRequest) {
    return this.onboardingService.getStatus(request.user.id);
  }

  /** Q503: levels a learner can choose as the goal of the topic course. */
  @Get('levels')
  @ApiEnvelope([LevelItemDto])
  getGoalLevels(): Promise<ApiSuccessResponse<LevelItemDto[]>> {
    return this.onboardingService.getGoalLevels();
  }

  @Get('goals/current')
  getCurrentGoal(@Req() request: AuthenticatedRequest) {
    return this.onboardingService.getCurrentGoal(request.user.id);
  }

  @Post('goals')
  setGoal(@Req() request: AuthenticatedRequest, @Body() dto: CreateGoalDto) {
    return this.onboardingService.setGoal(request.user.id, dto);
  }

  /** F3 (Q468): reminder switch and time of the current goal, in place; the plan is untouched. */
  @Put('goals/current/reminder')
  @AllowWithoutConsent((body) => body.reminderEnabled === false)
  updateReminder(
    @Req() request: AuthenticatedRequest,
    @Body() dto: UpdateReminderDto,
  ) {
    return this.onboardingService.updateReminder(request.user.id, dto);
  }
}
