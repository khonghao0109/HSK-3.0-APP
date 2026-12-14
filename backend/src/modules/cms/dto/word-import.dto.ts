import {
  IntersectionType,
  OmitType,
  PartialType,
  PickType,
} from '@nestjs/swagger';

import {
  CommitQuestionImportDto,
  PreviewQuestionImportDto,
} from './question-import.dto';
import { WordRevisionDto } from './word-authoring.dto';

/** M5.4 (Q99): same envelope and 150-row cap as the question import. */
export class PreviewWordImportDto extends PreviewQuestionImportDto {}

export class CommitWordImportDto extends CommitQuestionImportDto {}

const LIST_FIELDS = ['levelIds', 'meanings'] as const;

/**
 * One row: the body of `POST /admin/cms/words`, but a field may be left out.
 * Left out keeps the value of a word that already exists.
 */
export class WordImportRowDto extends IntersectionType(
  OmitType(WordRevisionDto, LIST_FIELDS),
  PartialType(PickType(WordRevisionDto, LIST_FIELDS)),
) {}
