import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

export class ReminderOptOutDto {
  @ApiProperty({
    description:
      'Raw one-click opt-out token from the study reminder email (43-character base64url string)',
    example: 'abcdefghijklmnopqrstuvwxyz0123456789-_ABCDE',
  })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/, {
    message: 'Token must be a valid 43-character base64url string.',
  })
  token!: string;
}

export class ReminderOptOutResponseDto {
  @ApiProperty({ enum: [false] })
  reminderEnabled!: false;
}
