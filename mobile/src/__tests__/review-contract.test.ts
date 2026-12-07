/** `GET/PUT/POST /review/*` shapes (api.md A.7b), M7.7c Pha D. */
import {
  parseReviewComplete,
  parseReviewCreate,
  parseReviewCurrent,
  parseReviewDue,
  parseReviewGrade,
  parseReviewOverview,
  parseReviewPreferences,
  parseReviewQueue,
} from '../api/review-contract';

const envelope = (data: unknown) => ({ success: true, data, meta: { requestId: 'r', timestamp: '2026-12-07T00:00:00.000Z' } });
const at = '2026-11-12T08:00:00.000Z';
const schedule = (state: string, intervalDays = 0) => ({ state, dueAt: at, intervalDays });
const word = {
  id: 12,
  hanzi: '学习',
  traditional: null,
  pinyin: 'xué xí',
  pinyinTone: null,
  example: null,
  meanings: [{ order: 1, en: 'to study', vi: null, partOfSpeech: null, usage: null, note: null }],
  levels: [],
  sources: [],
  audio: { mediaId: 31, mimeType: 'audio/mpeg', duration: 2 },
};
const item = {
  cardId: 7,
  state: 'new',
  dueAt: at,
  word,
  preview: { again: schedule('learning'), hard: schedule('learning'), good: schedule('learning'), easy: schedule('review', 4) },
};
const session = { sessionId: 41, status: 'in_progress', plannedCount: 3, reviewedCount: 0, startedAt: at, expiresAt: at };
const overview = {
  timezone: 'Asia/Ho_Chi_Minh',
  dueToday: 12,
  upcoming: { days3: 4, days7: 9, days14: 15 },
  retention7d: 87,
  calendar: [{ date: '2026-11-01', reviewed: 0 }],
  recentSessions: [{ sessionId: 41, completedAt: at, reviewedCount: 20, retentionPercent: null }],
};
const summary = { again: 1, hard: 0, good: 1, easy: 1, remembered: 2, forgot: 1, retentionPercent: 67, totalDurationMs: 6000 };
const preferences = { dailyCardLimit: 20, levelCodes: ['HSK3'], levels: [{ code: 'HSK1', name: 'HSK 1' }, { code: 'HSK3', name: 'HSK 3' }] };
const graded = { replayed: false, cardId: 7, grade: 'good', next: schedule('learning'), session: { reviewedCount: 1, plannedCount: 3 } };

describe('the A.7b shapes', () => {
  it('reads the overview, and home still reads only the due count of it', () => {
    expect(parseReviewOverview(envelope(overview))).toEqual(overview);
    expect(parseReviewDue(envelope(overview))).toEqual({ dueToday: 12 });
  });

  it('reads from the queue only whether today’s limit is used up (Q282)', () => {
    expect(parseReviewQueue(envelope({ dueCount: 3, dailyLimitReached: true, items: [] }))).toEqual({ dailyLimitReached: true });
    expect(() => parseReviewQueue(envelope({ dueCount: 3, items: [] }))).toThrow();
  });

  it('reads the preferences', () => {
    expect(parseReviewPreferences(envelope(preferences))).toEqual(preferences);
  });

  it('reads a created or resumed session', () => {
    expect(parseReviewCreate(envelope({ created: false, session }))).toEqual({ created: false, session });
  });

  it('reads the cards of the current session with their word and previews', () => {
    const read = parseReviewCurrent(envelope({ session, items: [item, { ...item, cardId: 8, word: { ...word, audio: null } }] }));
    expect(read.items.map((card) => [card.cardId, card.word.audio?.mediaId ?? null])).toEqual([[7, 31], [8, null]]);
    expect(read.items[0]!.preview.easy.dueAt).toBe(at);
    expect(read.items[0]!.word.meanings).toEqual([{ order: 1, en: 'to study', vi: null }]);
  });

  it('reads a grade result and a completed session', () => {
    expect(parseReviewGrade(envelope(graded)).session).toEqual({ reviewedCount: 1, plannedCount: 3 });
    expect(parseReviewComplete(envelope({ session: { ...session, status: 'completed', expiresAt: null }, summary })).summary).toEqual(summary);
  });
});

describe('shapes that are refused', () => {
  const without = (value: object, key: string) => Object.fromEntries(Object.entries(value).filter(([name]) => name !== key));

  it.each([
    ['an overview without its timezone', () => parseReviewOverview(envelope(without(overview, 'timezone')))],
    ['a negative due count', () => parseReviewOverview(envelope({ ...overview, dueToday: -1 }))],
    ['a retention above 100', () => parseReviewOverview(envelope({ ...overview, retention7d: 101 }))],
    ['a calendar day that is not a date', () => parseReviewOverview(envelope({ ...overview, calendar: [{ date: '1/11', reviewed: 0 }] }))],
    ['a daily limit the API does not take', () => parseReviewPreferences(envelope({ ...preferences, dailyCardLimit: 15 }))],
    ['preferences without the level options', () => parseReviewPreferences(envelope(without(preferences, 'levels')))],
    ['an unknown session status', () => parseReviewCreate(envelope({ created: true, session: { ...session, status: 'paused' } }))],
    ['a card without one of the four previews', () => parseReviewCurrent(envelope({ session, items: [{ ...item, preview: without(item.preview, 'hard') }] }))],
    ['a card with id 0', () => parseReviewCurrent(envelope({ session, items: [{ ...item, cardId: 0 }] }))],
    ['a word without hanzi', () => parseReviewCurrent(envelope({ session, items: [{ ...item, word: { ...word, hanzi: '' } }] }))],
    ['audio without a media id', () => parseReviewCurrent(envelope({ session, items: [{ ...item, word: { ...word, audio: { url: 'https://x' } } }] }))],
    ['an unknown grade', () => parseReviewGrade(envelope({ ...graded, grade: 'perfect' }))],
    ['a summary without the forgotten count', () => parseReviewComplete(envelope({ session, summary: without(summary, 'forgot') }))],
    ['a body outside the envelope', () => parseReviewOverview(overview)],
  ])('%s', (_name, parse) => expect(parse).toThrow());
});
