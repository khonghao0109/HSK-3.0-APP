/** A.9d mock exam on mobile (M7.7c Pha E, review and history Pha F): shapes, R11 keys, the calls and how a failure is read. */
import { ContractError } from '../api/client';
import {
  parseExamAnswerConflict,
  parseExamAnswerSave,
  parseExamAttempt,
  parseExamAttempts,
  parseExamGrants,
  parseExamResult,
  parseExamReview,
  parseExamSubmit,
  parseExamTestAt,
  parseExamTests,
} from '../api/exam-contract';
import { ApiError, NetworkError } from '../auth/session';
import {
  ExamAnswerConflict,
  examFailure,
  listAttempts,
  listTests,
  readAttempt,
  readGrants,
  readResult,
  readReview,
  readTest,
  saveAnswer,
  startAttempt,
  submitAttempt,
} from '../exam/exam-api';
import {
  answerRow,
  answerSave,
  attemptView,
  examSections,
  examServer,
  grantsView,
  historyItem,
  media,
  meta,
  ok,
  resultView,
  reviewQuestion,
  reviewView,
  section,
  submitView,
  testIntro,
  testListItem,
} from '../../test-support/exam-fixtures';

const body = (data: unknown, extraMeta: object = {}) => ({ success: true, data, meta: { ...meta, ...extraMeta } });
const pagination = { page: 1, limit: 20, total: 1, totalPages: 1 };
const conflict = (details: unknown) => ({ success: false, error: { code: 'EXAM_ANSWER_VERSION_CONFLICT', message: 'x', details }, meta });
const KEY = '6f1b7e0a-2c41-4a57-9d0e-8b3f5a1c2d4e';
const KEY_2 = '0b9d2c11-7a3e-4f60-8c15-2e4a6b8d0f13';
const KEY_3 = 'c3a1f5e7-9b2d-4c48-a6e0-1d3f5b7a9c2e';
const saveBody = (over: object = {}) => ({ answer: { choice: 'b' }, isFlagged: false, expectedVersion: null, idempotencyKey: KEY, ...over });

/** docs/api/api.md A.9d R11 (= backend exam.serializer.spec.ts, web exam-forbidden-keys.ts). */
const NEVER = [
  'correctAnswer', 'explanation', 'acceptedTexts', 'caseSensitive', 'tokenIds', 'optionId', 'isCorrect',
  'contentHash', 'questionId', 'questionVersion',
];

describe('exam contract: attempt view', () => {
  it('reads an attempt whose Listening section has one audio file', () => {
    const view = parseExamAttempt(body(attemptView()));
    expect(view.sections[0].audio).toEqual({ mediaId: 501, kind: 'audio', mimeType: 'audio/mpeg', durationMs: 600000 });
    expect('audio' in view.sections[1]).toBe(false);
    expect(view).toMatchObject({ id: 41, status: 'in_progress', serverNow: '2026-12-07T02:00:00.000Z', startedAt: '2026-12-07T02:00:00.000Z', expiresAt: '2026-12-07T02:40:00.000Z', remainingSeconds: 2400 });
    expect(view.sections.flatMap((item) => item.groups).flatMap((item) => item.questions).map((item) => item.type)).toEqual(['mcq', 'true_false', 'fill_blank', 'arrange_sentence', 'writing']);
    expect(view.sections[1].groups[0].image).toEqual({ mediaId: 601, kind: 'image', mimeType: 'image/png', durationMs: null, altText: 'Một tách trà' });
  });

  it('reads an older attempt without section audio', () => {
    const view = parseExamAttempt(body(attemptView({ sections: [section(1, 'listening', examSections()[0].groups)] })));
    expect(view.sections).toHaveLength(1);
    expect('audio' in view.sections[0]).toBe(false);
  });

  it('keeps the level of the test (the placement key list is not reused) and drops group.content', () => {
    const sections = examSections();
    sections[1].groups[0].content = { passage: '我喝茶。' };
    const view = parseExamAttempt(body(attemptView({ sections })));
    expect(view.test.levelCode).toBe('HSK1');
    expect('content' in view.sections[1].groups[0]).toBe(false);
  });

  it('reads the saved rows with their versions', () => {
    const answers = [answerRow('q1', { choice: 'b' }, { version: 3 }), answerRow('q2', { value: true }), answerRow('q3', { text: '茶' }), answerRow('q4', { order: ['t2', 't1', 't3'] }), answerRow('q5', null, { isFlagged: true })];
    const view = parseExamAttempt(body(attemptView({ answers })));
    expect(view.answers.map((row) => [row.questionKey, row.answer, row.version, row.isFlagged])).toEqual([
      ['q1', { choice: 'b' }, 3, false],
      ['q2', { value: true }, 1, false],
      ['q3', { text: '茶' }, 1, false],
      ['q4', { order: ['t2', 't1', 't3'] }, 1, false],
      ['q5', null, 1, true],
    ]);
  });

  it.each(NEVER)('refuses an attempt view that carries "%s" anywhere in it', (key) => {
    const nested = examSections();
    nested[0].groups[0].questions[0].answers = { options: [{ id: 'a', text: '苹果', [key]: true } as never] };
    expect(() => parseExamAttempt(body(attemptView({ sections: nested })))).toThrow();
    const inContent = examSections();
    inContent[1].groups[0].content = { [key]: 'x' };
    expect(() => parseExamAttempt(body(attemptView({ sections: inContent })))).toThrow();
    expect(() => parseExamAttempt(body({ ...attemptView(), [key]: 1 }))).toThrow();
    expect(() => parseExamAttempt(body(attemptView({ answers: [{ ...answerRow('q1', { choice: 'b' }), [key]: true } as never] })))).toThrow();
  });

  it.each([
    ['an unknown status', { status: 'paused' }],
    ['a negative clock', { remainingSeconds: -1 }],
    ['no clock', { remainingSeconds: undefined }],
    ['a server time that is not a date', { serverNow: 'now' }],
    ['a start time that is not a date', { startedAt: '07/12/2026' }],
    ['a row at version 0', { answers: [answerRow('q1', { choice: 'b' }, { version: 0 })] }],
    ['an answer of two shapes', { answers: [answerRow('q1', { choice: 'b', value: true })] }],
    ['a question type the API does not have', { sections: [section(1, 'reading', [{ ...examSections()[1].groups[0], questions: [{ ...examSections()[1].groups[0].questions[0], type: 'matching' } as never] }])] }],
    ['section audio that is null', { sections: [{ ...examSections()[0], audio: null }] }],
  ])('refuses an attempt view with %s', (_name, over) => {
    expect(() => parseExamAttempt(body({ ...attemptView(), ...over }))).toThrow();
  });

  it('refuses a body that is not the success envelope', () => {
    expect(() => parseExamAttempt(attemptView())).toThrow();
    expect(() => parseExamAttempt(body(null))).toThrow();
  });
});

describe('exam contract: saving one answer', () => {
  it('reads the saved row, its version and the server clock', () => {
    const reply = answerSave(answerRow('q1', { choice: 'b' }, { version: 4 }), { serverNow: '2026-12-07T02:03:00.000Z', remainingSeconds: 2220 });
    expect(parseExamAnswerSave(body(reply))).toEqual({
      questionKey: 'q1',
      answer: { choice: 'b' },
      isFlagged: false,
      version: 4,
      answeredAt: '2026-12-07T02:00:00.000Z',
      lastSavedAt: '2026-12-07T02:00:00.000Z',
      serverNow: '2026-12-07T02:03:00.000Z',
      remainingSeconds: 2220,
    });
  });

  it.each(NEVER)('refuses a save reply or a conflict that carries "%s"', (key) => {
    expect(() => parseExamAnswerSave(body({ ...answerSave(answerRow('q1', { choice: 'b' })), [key]: true }))).toThrow();
    expect(() => parseExamAnswerSave(body(answerSave(answerRow('q1', { choice: 'b', [key]: 'b' }))))).toThrow();
    expect(() => parseExamAnswerConflict(conflict({ current: { ...answerRow('q1', { choice: 'b' }), [key]: true } }))).toThrow();
  });

  it.each([
    ['no version', { version: undefined }],
    ['version 0', { version: 0 }],
    ['no remaining time', { remainingSeconds: undefined }],
    ['a question key that is not q<n>', { questionKey: 'first' }],
    ['a flag that is not a boolean', { isFlagged: 'yes' }],
  ])('refuses a save reply with %s', (_name, over) => {
    expect(() => parseExamAnswerSave(body({ ...answerSave(answerRow('q1', { choice: 'b' })), ...over }))).toThrow();
  });

  it('reads the winning row of a version conflict, or none', () => {
    expect(parseExamAnswerConflict(conflict({ current: answerRow('q1', { choice: 'c' }, { version: 5 }) }))).toMatchObject({ questionKey: 'q1', answer: { choice: 'c' }, version: 5 });
    expect(parseExamAnswerConflict(conflict({ current: null }))).toBeNull();
  });

  it('refuses a conflict without a readable current row', () => {
    expect(() => parseExamAnswerConflict(conflict({}))).toThrow();
    expect(() => parseExamAnswerConflict(conflict(undefined))).toThrow();
    expect(() => parseExamAnswerConflict(conflict({ current: { questionKey: 'q1' } }))).toThrow();
    expect(() => parseExamAnswerConflict(body(answerRow('q1', null)))).toThrow();
  });
});

describe('exam contract: list, intro, submit, grants, result', () => {
  it('reads a page of tests with its paging and the attempt in progress', () => {
    const item = testListItem({ status: 'in_progress', activeAttempt: { attemptId: 41, expiresAt: '2026-12-07T02:40:00.000Z' } });
    const done = testListItem({ testId: 12, status: 'done', latestAttempt: { attemptId: 40, status: 'timed_out', score: null, maxScore: null, submittedAt: '2026-12-06T02:40:00.000Z', resultAvailable: false } });
    const page = parseExamTests(body([item, done], { pagination: { page: 2, limit: 20, total: 22, totalPages: 2 } }));
    expect(page.pagination).toEqual({ page: 2, limit: 20, total: 22, totalPages: 2 });
    expect(page.items[0]).toEqual({
      testId: 11,
      title: 'Đề thi thử HSK 1 - số 1',
      levelCode: 'HSK1',
      duration: 40,
      questionCount: 5,
      skills: ['listening', 'reading'],
      status: 'in_progress',
      activeAttempt: { attemptId: 41, expiresAt: '2026-12-07T02:40:00.000Z' },
      latestAttempt: null,
    });
    expect(page.items[1].latestAttempt).toEqual({ attemptId: 40, status: 'timed_out', score: null, maxScore: null, submittedAt: '2026-12-06T02:40:00.000Z', resultAvailable: false });
  });

  it('refuses a list that is not the A.9d shape', () => {
    expect(() => parseExamTests(body([testListItem()]))).toThrow();
    expect(() => parseExamTests(body([testListItem()], { pagination: { ...pagination, totalPages: undefined } }))).toThrow();
    expect(() => parseExamTests(body([{ ...testListItem(), status: 'open' }], { pagination }))).toThrow();
    expect(() => parseExamTests(body([{ ...testListItem(), activeAttempt: undefined }], { pagination }))).toThrow();
    expect(() => parseExamTests(body({ items: [] }, { pagination }))).toThrow();
  });

  it('reads the intro of a test, with or without an attempt to resume', () => {
    expect(parseExamTestAt(body(testIntro())).intro).toMatchObject({ id: 11, durationMinutes: 40, questionCount: 5, sectionCount: 2, maxScore: 200, passScore: 120, activeAttempt: null });
    const active = { id: 41, startedAt: '2026-12-07T02:00:00.000Z', expiresAt: '2026-12-07T02:40:00.000Z', answeredCount: 2, questionCount: 5 };
    expect(parseExamTestAt(body(testIntro({ activeAttempt: active, passScore: null }))).intro.activeAttempt).toEqual(active);
    expect(parseExamTestAt(body(testIntro())).intro.sections[0]).toEqual({ orderIndex: 1, title: 'Nghe', skill: 'listening', questionCount: 2, maxScore: 100 });
  });

  it('hands over the server time of the intro reply and refuses one that is not a time', () => {
    expect(parseExamTestAt(body(testIntro(), { timestamp: '2026-12-07T02:05:00.000Z' })).at).toBe('2026-12-07T02:05:00.000Z');
    expect(() => parseExamTestAt(body(testIntro(), { timestamp: 'a moment ago' }))).toThrow();
  });

  it('refuses an intro that is not the A.9d shape', () => {
    expect(() => parseExamTestAt(body({ ...testIntro(), durationMinutes: '40' }))).toThrow();
    expect(() => parseExamTestAt(body({ ...testIntro(), sections: undefined }))).toThrow();
    expect(() => parseExamTestAt(body({ ...testIntro(), activeAttempt: { id: 41 } }))).toThrow();
  });

  it('reads a submit reply and refuses one that is not a submit', () => {
    expect(parseExamSubmit(body(submitView({ answeredCount: 3, unansweredCount: 2, flaggedCount: 1, replayed: true })))).toEqual({
      id: 41,
      status: 'submitted',
      submittedAt: '2026-12-07T02:10:00.000Z',
      serverNow: '2026-12-07T02:10:00.000Z',
      answeredCount: 3,
      unansweredCount: 2,
      flaggedCount: 1,
      replayed: true,
    });
    expect(() => parseExamSubmit(body(submitView({ status: 'in_progress' })))).toThrow();
    expect(() => parseExamSubmit(body({ ...submitView(), replayed: undefined }))).toThrow();
    expect(() => parseExamSubmit(body({ ...submitView(), isCorrect: true }))).toThrow();
  });

  it('reads media grants only in the relative signed form', () => {
    const grants = parseExamGrants(body(grantsView([501, 601], { unavailable: [777] })));
    expect(grants.grants[0]).toEqual({ mediaId: 501, kind: 'audio', url: `/api/v1/media/501/content?expires=1796609100&signature=${'ab'.repeat(32)}`, expiresAt: '2026-12-07T02:05:00.000Z' });
    expect(grants.grants[1].kind).toBe('image');
    expect(grants.unavailable).toEqual([777]);
    const withUrl = (url: string) => body({ grants: [{ ...grantsView().grants[0], url }], unavailable: [] });
    expect(() => parseExamGrants(withUrl('https://cdn.example.com/api/v1/media/501/content?expires=1'))).toThrow();
    expect(() => parseExamGrants(withUrl('/api/v1/media/501/access'))).toThrow();
    expect(() => parseExamGrants(withUrl('/api/v1/media/abc/content?expires=1'))).toThrow();
    expect(() => parseExamGrants(body({ grants: [{ ...grantsView().grants[0], expiresAt: 'soon' }], unavailable: [] }))).toThrow();
    expect(() => parseExamGrants(body({ grants: [] }))).toThrow();
  });

  it('reads a result with its score, pass state, parts and weak areas', () => {
    const result = parseExamResult(body(resultView()));
    expect(result).toMatchObject({ attemptId: 41, testId: 11, status: 'submitted', score: 160, maxScore: 200, passScore: 120, passed: true });
    expect(result.counts).toEqual({ answeredCount: 5, correctCount: 4, incorrectCount: 1, unansweredCount: 0 });
    expect(result.sections[1]).toEqual({ key: 's2', title: 'Đọc', skill: 'reading', questionCount: 3, correctCount: 2, score: 60, maxScore: 100 });
    expect(result.skills[0]).toEqual({ skill: 'listening', score: 100, maxScore: 100 });
    expect(result.weakAreas).toEqual([{ slug: 'tu-vung-do-an', name: 'Từ vựng đồ ăn', answered: 3, correct: 1, accuracy: 33.3, level: 'weak' }]);
    expect(parseExamResult(body(resultView({ status: 'timed_out', passScore: null, passed: null, weakAreas: [] })))).toMatchObject({ status: 'timed_out', passed: null, weakAreas: [] });
  });

  it('refuses a result that is not the A.9d shape', () => {
    expect(() => parseExamResult(body({ ...resultView(), status: 'in_progress' }))).toThrow();
    expect(() => parseExamResult(body({ ...resultView(), score: undefined }))).toThrow();
    expect(() => parseExamResult(body({ ...resultView(), passed: 'yes' }))).toThrow();
    expect(() => parseExamResult(body({ ...resultView(), weakAreas: [{ ...resultView().weakAreas[0], level: 'strong' }] }))).toThrow();
  });
});

describe('exam contract: the review of a finished attempt', () => {
  it('reads the answer key, the explanation and the verdict of every question', () => {
    const questions = [
      reviewQuestion(1, 'mcq', { learnerAnswer: { choice: 'b' }, explanation: '男：你吃什么？', isFlagged: true }),
      reviewQuestion(2, 'true_false', { learnerAnswer: { value: true } }),
      reviewQuestion(3, 'fill_blank', { sectionKey: 's2', groupKey: 's2-g1' }),
      reviewQuestion(4, 'arrange_sentence', { sectionKey: 's2', groupKey: 's2-g1', learnerAnswer: { order: ['t2', 't1', 't3'] } }),
    ];
    const review = parseExamReview(body(reviewView({ status: 'timed_out', questions })));
    expect(review).toMatchObject({ attemptId: 41, status: 'timed_out', testTitle: 'Đề thi thử HSK 1 - số 1', startedAt: '2026-12-07T02:00:00.000Z', submittedAt: '2026-12-07T02:10:00.000Z' });
    expect(review.questions[0]).toMatchObject({ key: 'q1', orderIndex: 1, type: 'mcq', learnerAnswer: { choice: 'b' }, correctAnswer: { optionId: 'a' }, explanation: '男：你吃什么？', isCorrect: false, isFlagged: true });
    expect(review.questions.map((item) => [item.correctAnswer, item.isCorrect, item.sectionKey, item.groupKey])).toEqual([
      [{ optionId: 'a' }, false, 's1', 's1-g1'],
      [{ value: true }, true, 's1', 's1-g1'],
      [{ acceptedTexts: ['茶', '茶水'], caseSensitive: false }, false, 's2', 's2-g1'],
      [{ tokenIds: ['t2', 't1', 't3'] }, true, 's2', 's2-g1'],
    ]);
    expect(review.questions[2]).toMatchObject({ learnerAnswer: null, explanation: null });
  });

  it('reads the media of a question and of its group as references', () => {
    const audio = media(801);
    const image = media(601, 'image', { altText: 'Một tách trà' });
    const review = parseExamReview(body(reviewView({ questions: [reviewQuestion(1, 'mcq', { audio, groupMedia: { audio: media(701), image } })] })));
    expect(review.questions[0].audio).toEqual({ mediaId: 801, kind: 'audio', mimeType: 'audio/mpeg', durationMs: 600000 });
    expect(review.questions[0].image).toBeNull();
    expect(review.questions[0].groupMedia).toEqual({ audio: media(701), image: { mediaId: 601, kind: 'image', mimeType: 'image/png', durationMs: null, altText: 'Một tách trà' } });
  });

  it.each(['in_progress', 'invalidated'])('refuses a review whose attempt is "%s"', (status) => {
    expect(() => parseExamReview(body({ ...reviewView(), status }))).toThrow();
  });

  it('drops what a media reference carries beyond the reference: an address never reaches the screen', () => {
    const signed = { ...media(801), url: `/api/v1/media/801/content?expires=1&signature=${'ab'.repeat(32)}`, sizeBytes: 1024 };
    const picture = { ...media(601, 'image'), src: 'https://cdn.example.com/601.png', width: 640 };
    const review = parseExamReview(body(reviewView({ questions: [reviewQuestion(1, 'mcq', { audio: signed, image: picture as never, groupMedia: { audio: signed, image: null } })] })));
    expect(review.questions[0].audio).toEqual(media(801));
    expect(review.questions[0].image).toEqual(media(601, 'image'));
    expect(review.questions[0].groupMedia).toEqual({ audio: media(801), image: null });
    expect(JSON.stringify(review)).not.toMatch(/signature=|cdn\.example|sizeBytes|width/);
  });

  it.each([
    ['no verdict', { isCorrect: undefined }],
    ['no answer key', { correctAnswer: null }],
    ['an explanation that is neither text nor null', { explanation: undefined }],
    ['no flag', { isFlagged: undefined }],
    ['an answer that is not an object', { learnerAnswer: 'b' }],
    ['a question key that is not q<n>', { key: 'first' }],
    ['a section key that is not s<n>', { sectionKey: 'listening' }],
    ['a group key that is not s<n>-g<n>', { groupKey: 'g1' }],
    ['no group media', { groupMedia: undefined }],
    ['a type the API does not have', { type: 'matching' }],
  ])('refuses a review question with %s', (_name, over) => {
    expect(() => parseExamReview(body(reviewView({ questions: [{ ...reviewQuestion(1), ...over } as never] })))).toThrow();
  });

  it('refuses a body that is not the success envelope', () => {
    expect(() => parseExamReview(reviewView())).toThrow();
    expect(() => parseExamReview(body({ ...reviewView(), questions: undefined }))).toThrow();
  });
});

describe('exam contract: the answer key stays out of an open exam', () => {
  // The review parser is the only one that may read these; every body of the room still fails as a whole.
  it.each(['correctAnswer', 'explanation', 'acceptedTexts'])('the attempt view, a save, a conflict, a submit and the grants refuse "%s"', (key) => {
    expect(() => parseExamAttempt(body({ ...attemptView(), [key]: 'x' }))).toThrow();
    expect(() => parseExamAnswerSave(body({ ...answerSave(answerRow('q1', { choice: 'b' })), [key]: 'x' }))).toThrow();
    expect(() => parseExamAnswerConflict(conflict({ current: { ...answerRow('q1', { choice: 'b' }), [key]: 'x' } }))).toThrow();
    expect(() => parseExamSubmit(body({ ...submitView(), [key]: 'x' }))).toThrow();
    expect(() => parseExamGrants(body({ ...grantsView(), [key]: 'x' }))).toThrow();
    expect(() => parseExamGrants(body(grantsView([501], { grants: [{ ...grantsView([501]).grants[0], [key]: 'x' } as never] })))).toThrow();
  });

  it('an attempt view that carries review questions is refused', () => {
    expect(() => parseExamAttempt(body({ ...attemptView(), questions: reviewView().questions }))).toThrow();
    const sections = examSections();
    sections[0].groups[0].questions[0] = reviewQuestion(1, 'mcq', { explanation: '男：你好' }) as never;
    expect(() => parseExamAttempt(body(attemptView({ sections })))).toThrow();
  });
});

describe('exam contract: history', () => {
  it('reads a page of finished attempts with its paging', () => {
    const waiting = historyItem({ attemptId: 40, status: 'timed_out', score: null, maxScore: null, passScore: null, passed: null, skills: [] });
    const page = parseExamAttempts(body([historyItem(), waiting], { pagination: { page: 2, limit: 20, total: 22, totalPages: 2 } }));
    expect(page.pagination).toEqual({ page: 2, limit: 20, total: 22, totalPages: 2 });
    expect(page.items[0]).toEqual({
      attemptId: 41,
      testId: 11,
      testTitle: 'Đề thi thử HSK 1 - số 1',
      levelCode: 'HSK1',
      status: 'submitted',
      finishedAt: '2026-12-07T02:10:00.000Z',
      score: 160,
      maxScore: 200,
      passScore: 120,
      passed: true,
      skills: [
        { skill: 'listening', score: 100, maxScore: 100 },
        { skill: 'reading', score: 60, maxScore: 100 },
      ],
    });
    expect(page.items[1]).toMatchObject({ status: 'timed_out', score: null, maxScore: null, passed: null, skills: [] });
    expect(parseExamAttempts(body([], { pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } }))).toEqual({ items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } });
  });

  it('refuses a history page that is not the A.9d shape', () => {
    expect(() => parseExamAttempts(body([historyItem()]))).toThrow();
    expect(() => parseExamAttempts(body([historyItem()], { pagination: { ...pagination, total: undefined } }))).toThrow();
    expect(() => parseExamAttempts(body([{ ...historyItem(), status: 'in_progress' }], { pagination }))).toThrow();
    expect(() => parseExamAttempts(body([{ ...historyItem(), finishedAt: 'yesterday' }], { pagination }))).toThrow();
    expect(() => parseExamAttempts(body([{ ...historyItem(), passed: 'yes' }], { pagination }))).toThrow();
    expect(() => parseExamAttempts(body([{ ...historyItem(), skills: undefined }], { pagination }))).toThrow();
    expect(() => parseExamAttempts(body({ items: [] }, { pagination }))).toThrow();
  });
});

describe('exam api over the in-memory server', () => {
  it('reads the review once the attempt is over, graded against the saved rows', async () => {
    const server = examServer({ answers: [answerRow('q1', { choice: 'a' }), answerRow('q3', { text: '水' }, { isFlagged: true })] });
    await expect(readReview(server, 41)).rejects.toMatchObject({ status: 409, code: 'EXAM_ATTEMPT_NOT_TERMINAL' });
    await submitAttempt(server, 41, KEY);
    const review = await readReview(server, 41);
    expect(server.reviews().map((call) => [call.method, call.path])).toEqual([
      ['GET', '/exam/attempts/41/review'],
      ['GET', '/exam/attempts/41/review'],
    ]);
    expect(review.questions.map((item) => [item.key, item.isCorrect, item.learnerAnswer, item.isFlagged])).toEqual([
      ['q1', true, { choice: 'a' }, false],
      ['q2', false, null, false],
      ['q3', false, { text: '水' }, true],
      ['q4', false, null, false],
      ['q5', false, null, false],
    ]);
    expect(review.questions[2].groupMedia.image).toMatchObject({ mediaId: 601, kind: 'image' });
    server.close('invalidated');
    await expect(readReview(server, 41)).rejects.toMatchObject({ status: 409, code: 'EXAM_ATTEMPT_CLOSED' });
    await expect(readReview(server, 77)).rejects.toMatchObject({ status: 404, code: 'EXAM_ATTEMPT_NOT_FOUND' });
  });

  it('times an overdue attempt out on the review read', async () => {
    const server = examServer();
    server.expire();
    expect((await readReview(server, 41)).status).toBe('timed_out');
    expect(server.status()).toBe('timed_out');
  });

  it('lists finished attempts 20 a page, with the level only when one is chosen', async () => {
    const history = Array.from({ length: 21 }, (_, index) => historyItem({ attemptId: 100 - index, levelCode: index === 20 ? 'HSK2' : 'HSK1' }));
    const server = examServer({ history });
    const first = await listAttempts(server, { page: 1 });
    const second = await listAttempts(server, { page: 2, levelCode: null });
    const level = await listAttempts(server, { page: 1, levelCode: 'HSK7_9' });
    expect(server.histories().map((call) => [call.method, call.path])).toEqual([
      ['GET', '/exam/attempts?page=1&limit=20'],
      ['GET', '/exam/attempts?page=2&limit=20'],
      ['GET', '/exam/attempts?page=1&limit=20&levelCode=HSK7_9'],
    ]);
    expect([first.items.length, first.pagination]).toEqual([20, { page: 1, limit: 20, total: 21, totalPages: 2 }]);
    expect(second.items.map((item) => [item.attemptId, item.levelCode])).toEqual([[80, 'HSK2']]);
    expect(level).toEqual({ items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } });
  });

  it('lists an attempt only once it is over, and never closes it by listing', async () => {
    const server = examServer();
    expect((await listAttempts(server, { page: 1 })).items).toEqual([]);
    server.expire();
    expect((await listAttempts(server, { page: 1 })).items).toMatchObject([{ attemptId: 41, status: 'timed_out', finishedAt: '2026-12-07T02:40:00.000Z' }]);
    expect(server.status()).toBe('in_progress');
  });

  it('turns a review that is not the A.9d shape into a contract error', async () => {
    const server = examServer({ status: 'submitted', review: { status: 'in_progress' as never } });
    await expect(readReview(server, 41)).rejects.toBeInstanceOf(ContractError);
  });

  it('lists tests with only the filters that were chosen', async () => {
    const server = examServer({ tests: [testListItem(), testListItem({ testId: 12, levelCode: 'HSK2', skills: ['reading'] })] });
    const all = await listTests(server, {});
    const filtered = await listTests(server, { levelCode: 'HSK1', skill: 'listening', sort: 'score', page: 1 });
    expect(server.calls.map((call) => [call.method, call.path])).toEqual([
      ['GET', '/exam/tests'],
      ['GET', '/exam/tests?levelCode=HSK1&skill=listening&sort=score&page=1'],
    ]);
    expect(all.pagination).toEqual({ page: 1, limit: 20, total: 2, totalPages: 1 });
    expect(filtered.items.map((item) => item.testId)).toEqual([11]);
  });

  it('reads the intro, then starts with the key in the JSON body and no header', async () => {
    const server = examServer({ started: false });
    expect(await readTest(server, 11)).toMatchObject({ intro: { activeAttempt: null }, at: meta.timestamp });
    const created = await startAttempt(server, 11, KEY);
    const again = await startAttempt(server, 11, KEY);
    expect(server.starts().map((call) => [call.path, call.body])).toEqual([
      ['/exam/tests/11/attempts', { idempotencyKey: KEY }],
      ['/exam/tests/11/attempts', { idempotencyKey: KEY }],
    ]);
    expect(new Headers(server.request.mock.calls[1][1]?.headers).get('Idempotency-Key')).toBeNull();
    expect([created.id, again.id, created.status]).toEqual([41, 41, 'in_progress']);
    expect((await readTest(server, 11)).intro.activeAttempt).toMatchObject({ id: 41, answeredCount: 0, questionCount: 5 });
  });

  it('saves an answer with its expected version and reads the new one', async () => {
    const server = examServer();
    const first = await saveAnswer(server, 41, 'q1', saveBody());
    const second = await saveAnswer(server, 41, 'q1', saveBody({ answer: { choice: 'c' }, isFlagged: true, expectedVersion: 1, idempotencyKey: KEY_2 }));
    expect([first.version, second.version, second.isFlagged]).toEqual([1, 2, true]);
    expect(server.saves().map((call) => [call.method, call.path, call.idempotencyKey, call.expectedVersion])).toEqual([
      ['PUT', '/exam/attempts/41/answers/q1', KEY, null],
      ['PUT', '/exam/attempts/41/answers/q1', KEY_2, 1],
    ]);
    expect(server.saves()[0].body).toEqual({ answer: { choice: 'b' }, isFlagged: false, expectedVersion: null, idempotencyKey: KEY });
    expect(server.row('q1')?.answer).toEqual({ choice: 'c' });
  });

  it('answers a resent save with the same row and no new version', async () => {
    const server = examServer();
    await saveAnswer(server, 41, 'q2', saveBody({ answer: { value: true } }));
    expect((await saveAnswer(server, 41, 'q2', saveBody({ answer: { value: true } }))).version).toBe(1);
    await expect(saveAnswer(server, 41, 'q2', saveBody({ answer: { value: false } }))).rejects.toMatchObject({ status: 409, code: 'EXAM_IDEMPOTENCY_KEY_REUSED' });
  });

  it('raises a version conflict with the row that won', async () => {
    const server = examServer({ answers: [answerRow('q1', { choice: 'a' })] });
    server.bump('q1', { choice: 'c' });
    const error: unknown = await saveAnswer(server, 41, 'q1', saveBody({ expectedVersion: 1 })).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ExamAnswerConflict);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, code: 'EXAM_ANSWER_VERSION_CONFLICT', current: { questionKey: 'q1', answer: { choice: 'c' }, version: 2 } });
    const none: unknown = await saveAnswer(server, 41, 'q3', saveBody({ answer: { text: '茶' }, expectedVersion: 7, idempotencyKey: KEY_2 })).catch((caught: unknown) => caught);
    expect(none).toMatchObject({ code: 'EXAM_ANSWER_VERSION_CONFLICT', current: null });
  });

  it('refuses an answer the question type cannot take', async () => {
    const server = examServer();
    await expect(saveAnswer(server, 41, 'q5', saveBody({ answer: { text: '我' } }))).rejects.toMatchObject({ status: 400, code: 'EXAM_ANSWER_INVALID' });
    await expect(saveAnswer(server, 41, 'q4', saveBody({ answer: { order: ['t1', 't2'] } }))).rejects.toMatchObject({ status: 400, code: 'EXAM_ANSWER_INVALID' });
    await expect(saveAnswer(server, 41, 'q9', saveBody())).rejects.toMatchObject({ status: 404, code: 'EXAM_QUESTION_NOT_FOUND' });
    expect(server.row('q5')).toBeUndefined();
  });

  it('reads a queued failure as a network error or as an API code and status', async () => {
    const server = examServer();
    server.failNext('network');
    const network: unknown = await saveAnswer(server, 41, 'q1', saveBody()).catch((caught: unknown) => caught);
    expect(network).toBeInstanceOf(NetworkError);
    expect(examFailure(network)).toEqual({ reason: 'retry', status: null, code: null, network: true });
    expect(server.row('q1')).toBeUndefined();

    server.failNext({ status: 429, code: 'TOO_MANY_REQUESTS' }, (call) => call.method === 'POST');
    expect((await readAttempt(server, 41)).id).toBe(41);
    const limited: unknown = await submitAttempt(server, 41, KEY).catch((caught: unknown) => caught);
    expect(examFailure(limited)).toEqual({ reason: 'rate_limited', status: 429, code: 'TOO_MANY_REQUESTS', network: false });
    expect(server.status()).toBe('in_progress');
    expect(examFailure(new ContractError('/exam/attempts/41'))).toEqual({ reason: 'retry', status: null, code: null, network: false });
  });

  it('follows the server clock, and times out on the first request past the grace', async () => {
    const server = examServer({ durationMinutes: 40 });
    server.advance(90);
    expect(await readAttempt(server, 41)).toMatchObject({ serverNow: '2026-12-07T02:01:30.000Z', remainingSeconds: 2310, status: 'in_progress' });
    server.advance(2313);
    // 3 s past the deadline: still inside the 5 s grace.
    expect(await readAttempt(server, 41)).toMatchObject({ remainingSeconds: 0, status: 'in_progress' });
    expect((await saveAnswer(server, 41, 'q1', saveBody())).remainingSeconds).toBe(0);
    server.expire();
    await expect(readGrants(server, 41)).rejects.toMatchObject({ status: 409, code: 'EXAM_ATTEMPT_EXPIRED' });
    expect(server.status()).toBe('in_progress');
    await expect(saveAnswer(server, 41, 'q1', saveBody({ expectedVersion: 1, idempotencyKey: KEY_2 }))).rejects.toMatchObject({ status: 409, code: 'EXAM_ATTEMPT_EXPIRED' });
    await expect(saveAnswer(server, 41, 'q1', saveBody({ expectedVersion: 1, idempotencyKey: KEY_2 }))).rejects.toMatchObject({ status: 409, code: 'EXAM_ATTEMPT_CLOSED' });
    expect(await readAttempt(server, 41)).toMatchObject({ status: 'timed_out', remainingSeconds: 0, serverNow: '2026-12-07T02:40:06.000Z' });
    expect((await readResult(server, 41)).status).toBe('timed_out');
  });

  it('submits once per key and then serves the result', async () => {
    const server = examServer({ answers: [answerRow('q1', { choice: 'b' }), answerRow('q2', null, { isFlagged: true })] });
    await expect(readResult(server, 41)).rejects.toMatchObject({ status: 409, code: 'EXAM_ATTEMPT_NOT_TERMINAL' });
    server.advance(600);
    const first = await submitAttempt(server, 41, KEY);
    const replay = await submitAttempt(server, 41, KEY);
    expect(first).toMatchObject({ id: 41, status: 'submitted', submittedAt: '2026-12-07T02:10:00.000Z', answeredCount: 1, unansweredCount: 4, flaggedCount: 1, replayed: false });
    expect(replay.replayed).toBe(true);
    expect(server.submits().map((call) => [call.path, call.body])).toEqual([
      ['/exam/attempts/41/submit', { idempotencyKey: KEY }],
      ['/exam/attempts/41/submit', { idempotencyKey: KEY }],
    ]);
    await expect(submitAttempt(server, 41, KEY_2)).rejects.toMatchObject({ status: 409, code: 'EXAM_ATTEMPT_ALREADY_SUBMITTED' });
    expect(examFailure(await submitAttempt(server, 41, KEY_3).catch((caught: unknown) => caught))).toEqual({ reason: 'conflict', status: 409, code: 'EXAM_ATTEMPT_ALREADY_SUBMITTED', network: false });
    expect(await readResult(server, 41)).toMatchObject({ attemptId: 41, score: 160, maxScore: 200, passed: true });
    expect((await readAttempt(server, 41)).remainingSeconds).toBe(0);
  });

  it('grants every media of the paper for at most five minutes', async () => {
    const server = examServer({ unavailable: [601] });
    const grants = await readGrants(server, 41);
    expect(server.grantReads().map((call) => call.path)).toEqual(['/exam/attempts/41/media-grants']);
    expect(grants.grants.map((grant) => [grant.mediaId, grant.kind, grant.expiresAt])).toEqual([[501, 'audio', '2026-12-07T02:05:00.000Z']]);
    expect(grants.grants[0].url.startsWith('/api/v1/media/501/content?expires=')).toBe(true);
    expect(grants.unavailable).toEqual([601]);
  });

  it('starts a new attempt once the old one is over, and knows no other attempt', async () => {
    const server = examServer();
    expect((await startAttempt(server, 11, KEY)).id).toBe(41);
    server.close('invalidated');
    await expect(readResult(server, 41)).rejects.toMatchObject({ status: 409, code: 'EXAM_ATTEMPT_CLOSED' });
    server.advance(60);
    expect(await startAttempt(server, 11, KEY_2)).toMatchObject({ id: 42, status: 'in_progress', startedAt: '2026-12-07T02:01:00.000Z', remainingSeconds: 2400 });
    await expect(readAttempt(server, 41)).rejects.toMatchObject({ status: 404, code: 'EXAM_ATTEMPT_NOT_FOUND' });
    await expect(readTest(server, 99)).rejects.toMatchObject({ status: 404, code: 'EXAM_TEST_NOT_FOUND' });
  });

  it('turns an attempt view that leaks an answer key into a contract error', async () => {
    const leaking = { ...attemptView(), sections: [{ ...examSections()[0], explanation: '男：你好' }] };
    const server = examServer({ route: (call) => (call.method === 'GET' ? ok(leaking) : undefined) });
    await expect(readAttempt(server, 41)).rejects.toBeInstanceOf(ContractError);
    const unreadable = examServer({ route: (call) => (call.method === 'PUT' ? new Response(JSON.stringify({ success: false, error: { code: 'EXAM_ANSWER_VERSION_CONFLICT', message: 'x' }, meta }), { status: 409 }) : undefined) });
    await expect(saveAnswer(unreadable, 41, 'q1', saveBody())).rejects.toBeInstanceOf(ContractError);
  });
});
