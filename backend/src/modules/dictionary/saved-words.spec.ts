import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

import { SavedWordsQueryDto } from './dto/saved-words.dto';
import { toSavedWord, type SavedWordRecord } from './saved-words';

function parse(query: Record<string, unknown>) {
  const dto = plainToInstance(SavedWordsQueryDto, query, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return { dto, failed: errors.map((error) => error.property) };
}

describe('SavedWordsQueryDto (Q481)', () => {
  it('defaults to page 1 of 20 without a filter', () => {
    const { dto, failed } = parse({});
    expect(failed).toEqual([]);
    expect(dto).toMatchObject({ page: 1, limit: 20 });
    expect(dto.levelCode).toBeUndefined();
    expect(dto.q).toBeUndefined();
  });

  it('accepts a limit of 50 and rejects 51 and 0', () => {
    expect(parse({ limit: '50' }).failed).toEqual([]);
    expect(parse({ limit: '51' }).failed).toEqual(['limit']);
    expect(parse({ limit: '0' }).failed).toEqual(['limit']);
  });

  it('accepts a curriculum Level code, trimmed, and rejects any other', () => {
    expect(parse({ levelCode: 'HSK7_9' }).failed).toEqual([]);
    const trimmed = parse({ levelCode: ' HSK1 ' });
    expect(trimmed.failed).toEqual([]);
    expect(trimmed.dto.levelCode).toBe('HSK1');
    expect(parse({ levelCode: 'HSK8' }).failed).toEqual(['levelCode']);
    expect(parse({ levelCode: 'hsk1' }).failed).toEqual(['levelCode']);
  });

  it('takes q as free text: the search rules decide later whether it filters', () => {
    const { dto, failed } = parse({ q: '<script>' });
    expect(failed).toEqual([]);
    expect(dto.q).toBe('<script>');
  });
});

describe('toSavedWord (Q481)', () => {
  const savedAt = new Date('2026-12-10T08:30:00.000Z');
  const meaning = (meaningVi: string | null) => ({ meaningVi });
  const record = (
    overrides: Partial<SavedWordRecord> = {},
  ): SavedWordRecord => ({
    id: 12,
    hanzi: '学习',
    pinyin: 'xué xí',
    meanings: [
      meaning(null),
      meaning('  '),
      meaning('học tập'),
      meaning('học'),
    ],
    wordLevels: [{ level: { code: 'HSK1' } }, { level: { code: 'HSK2' } }],
    audio: {
      id: 7,
      type: 'audio',
      mimeType: 'audio/mpeg',
      duration: 2,
      processingStatus: 'ready',
      deletedAt: null,
    },
    ...overrides,
  });

  it('maps the first non-blank Vietnamese meaning, the first public Level and ready audio', () => {
    expect(toSavedWord(record(), savedAt)).toEqual({
      wordId: 12,
      hanzi: '学习',
      pinyin: 'xué xí',
      meaningVi: 'học tập',
      levelCode: 'HSK1',
      audio: { mediaId: 7, mimeType: 'audio/mpeg', duration: 2 },
      savedAt,
    });
  });

  it('returns null meaningVi, levelCode and audio when the word has none usable', () => {
    const item = toSavedWord(
      record({
        meanings: [meaning(null), meaning('')],
        wordLevels: [],
        audio: {
          id: 7,
          type: 'audio',
          mimeType: 'audio/mpeg',
          duration: 2,
          processingStatus: 'processing',
          deletedAt: null,
        },
      }),
      savedAt,
    );
    expect(item).toMatchObject({
      meaningVi: null,
      levelCode: null,
      audio: null,
    });
    expect(toSavedWord(record({ audio: null }), savedAt).audio).toBeNull();
  });
});
