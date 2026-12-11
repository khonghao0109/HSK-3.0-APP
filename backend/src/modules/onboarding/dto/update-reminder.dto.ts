import { IsOptional, IsString, Matches } from 'class-validator';

import { IsStrictBoolean } from '../../../common/decorators/is-strict-boolean.decorator';

/**
 * GĐ5-CLOSE F3 (Q468): only the study reminder of the current goal. The same
 * rules as CreateGoalDto: a time only while the reminder is on (Q11).
 */
export class UpdateReminderDto {
  @IsStrictBoolean()
  reminderEnabled!: boolean;

  @IsOptional()
  @IsString()
  @Matches(/^(?:[01]\d|2[0-3]):[0-5]\d$/, {
    message: 'reminderTime must use HH:mm (24-hour) format.',
  })
  reminderTime?: string | null;
}
