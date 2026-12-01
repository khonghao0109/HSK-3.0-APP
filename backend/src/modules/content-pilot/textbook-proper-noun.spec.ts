import {
  PROPER_NOUN_POS,
  decideTextbookWordPublish,
  type TextbookWordPublishCandidate,
} from './textbook-proper-noun';
import { TEXTBOOK_DATA_SOURCE } from './textbook-seeddata.converter';

const BASE: TextbookWordPublishCandidate = {
  publish: true,
  status: 'draft',
  deletedAt: null,
  sourceCodes: [TEXTBOOK_DATA_SOURCE.code],
  pinyinTone: 'ti1 zu2 qiu2',
  meaningVi: 'đá bóng',
  pinyinToneTaken: false,
};

// M2.13b FIX-3 published textbook proper nouns; PO 30/11/2026 extends it to
// every textbook-only draft Word that meets the published-Word conditions.
describe('decideTextbookWordPublish (M2.13f 2b-3)', () => {
  it('publishes a textbook-only draft of any part of speech', () => {
    expect(PROPER_NOUN_POS).toBe('Danh từ riêng');
    expect(decideTextbookWordPublish(BASE)).toBe('publish');
  });

  it.each<[string, Partial<TextbookWordPublishCandidate>, string]>([
    [
      'another data source',
      { sourceCodes: ['HSK_DICTIONARY'] },
      'not_textbook_draft',
    ],
    [
      'a dictionary word that also has the textbook source',
      { sourceCodes: [TEXTBOOK_DATA_SOURCE.code, 'HSK_DICTIONARY'] },
      'not_textbook_draft',
    ],
    ['no data source', { sourceCodes: [] }, 'not_textbook_draft'],
    [
      'an already published word',
      { status: 'published' },
      'not_textbook_draft',
    ],
    ['an archived word', { status: 'archived' }, 'not_textbook_draft'],
    [
      'a soft-deleted word',
      { deletedAt: new Date('2026-11-24T00:00:00Z') },
      'not_textbook_draft',
    ],
    ['a dry-run', { publish: false }, 'dry_run'],
    ['no derivable pinyinTone', { pinyinTone: null }, 'no_pinyin_tone'],
    ['no Vietnamese meaning', { meaningVi: '  ' }, 'no_meaning'],
    ['a missing meaning', { meaningVi: null }, 'no_meaning'],
    [
      'a pinyinTone another Word with the same hanzi and pinyin already has',
      { pinyinToneTaken: true },
      'pinyin_tone_conflict',
    ],
  ])('refuses %s', (_label, change, reason) => {
    expect(decideTextbookWordPublish({ ...BASE, ...change })).toBe(reason);
  });
});
