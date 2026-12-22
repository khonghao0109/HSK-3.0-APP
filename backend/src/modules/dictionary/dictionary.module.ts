import { Module } from '@nestjs/common';
import { DictionaryController } from './dictionary.controller';
import { DictionaryService } from './dictionary.service';
import { DictionaryTranslateService } from './dictionary-translate.service';

@Module({
  controllers: [DictionaryController],
  providers: [DictionaryService, DictionaryTranslateService],
})
export class DictionaryModule {}
