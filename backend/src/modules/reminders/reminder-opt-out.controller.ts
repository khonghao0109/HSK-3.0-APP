import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { ipTracker } from '../../common/guards/custom-throttler.guard';
import { ApiEnvelope } from '../../common/openapi/api-envelope.decorator';
import {
  ReminderOptOutDto,
  ReminderOptOutResponseDto,
} from './reminder-opt-out.dto';
import { ReminderOptOutService } from './reminder-opt-out.service';

export const REMINDER_OPT_OUT_IP_LIMIT = 10;

/** Test runs (backend and browser E2E) post more than 10 from one loopback address. */
export function reminderOptOutIpLimit(): number {
  return process.env.NODE_ENV === 'test' ? 30 : REMINDER_OPT_OUT_IP_LIMIT;
}

/** M5.8 (Q480): public, no JWT; the token is the only credential. */
@Controller('reminders')
export class ReminderOptOutController {
  constructor(private readonly service: ReminderOptOutService) {}

  @Post('opt-out')
  @HttpCode(HttpStatus.OK)
  @Throttle({
    default: {
      limit: reminderOptOutIpLimit,
      ttl: 15 * 60 * 1000,
      getTracker: ipTracker,
    },
  })
  @ApiEnvelope(ReminderOptOutResponseDto)
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Study reminders are off (idempotent).',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'REMINDER_LINK_INVALID: unknown, expired (30 days) or inactive account.',
  })
  optOut(@Body() dto: ReminderOptOutDto) {
    return this.service.optOut(dto.token);
  }
}
