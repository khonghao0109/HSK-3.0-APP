import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { LegalModule } from '../legal/legal.module';
import { AlignerSource } from './aligner-source';
import { PronunciationController } from './pronunciation.controller';
import { PronunciationService } from './pronunciation.service';

@Module({
  imports: [PrismaModule, LegalModule],
  controllers: [PronunciationController],
  providers: [PronunciationService, AlignerSource],
})
export class PronunciationModule {}
