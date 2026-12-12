import { ApiProperty } from '@nestjs/swagger';

import { IsStrictBoolean } from '../../../common/decorators/is-strict-boolean.decorator';

/** M7.3 (Q485): the app says whether it schedules study reminders on this device. */
export class SetReminderDeviceDto {
  @ApiProperty({
    description:
      'true: the app schedules study reminders on a device (stamps the time, the reminder email is skipped while recent); false: it does not (clears it).',
    example: true,
  })
  @IsStrictBoolean()
  active!: boolean;
}

export class ReminderDeviceResponseDto {
  @ApiProperty({
    description: 'Whether the app is now recorded as reminding.',
    example: true,
  })
  active!: boolean;
}
