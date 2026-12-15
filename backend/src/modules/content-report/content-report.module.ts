import { Module } from '@nestjs/common';

import { PrismaModule } from '../../prisma/prisma.module';

import { AdminContentReportController } from './admin-content-report.controller';
import { AdminContentReportService } from './admin-content-report.service';
import { ContentReportController } from './content-report.controller';
import { ContentReportService } from './content-report.service';

@Module({
  imports: [PrismaModule],
  controllers: [ContentReportController, AdminContentReportController],
  providers: [ContentReportService, AdminContentReportService],
})
export class ContentReportModule {}
