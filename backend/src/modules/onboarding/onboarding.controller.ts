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

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { OPENAPI_BEARER_AUTH } from '../../common/openapi/openapi.constants';

import { CreateGoalDto } from './dto/create-goal.dto';
import { UpdateReminderDto } from './dto/update-reminder.dto';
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
  updateReminder(
    @Req() request: AuthenticatedRequest,
    @Body() dto: UpdateReminderDto,
  ) {
    return this.onboardingService.updateReminder(request.user.id, dto);
  }
}
