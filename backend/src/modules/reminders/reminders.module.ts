import { Module } from '@nestjs/common';

import { ReminderOptOutController } from './reminder-opt-out.controller';
import { ReminderOptOutService } from './reminder-opt-out.service';

/** API side of study reminders; the sending job lives in WorkerModule. */
@Module({
  controllers: [ReminderOptOutController],
  providers: [ReminderOptOutService],
})
export class RemindersModule {}
