/**
 * Mock-exam DTO builders and an in-memory exam server for the tests (api.md A.9d shapes, typed
 * against openapi.json). The server keeps its own clock: it never reads the device clock or the
 * jest timers, a test moves it with `advance` / `expire`.
 */
import type { components } from '../src/api/backend-generated-types';
import { NetworkError } from '../src/auth/session';

type Schemas = components['schemas'];
export type Media = Schemas['ExamSnapshotMediaDto'];
export type Question = Schemas['ExamAttemptQuestionDto'];
export type Group = Schemas['ExamAttemptGroupDto'];
export type Section = Schemas['ExamAttemptSectionDto'];
export type AnswerRow = Schemas['ExamAnswerViewDto'];
export type AttemptView = Schemas['ExamAttemptViewDto'];
export type AttemptStatus = AttemptView['status'];
export type ListItem = Schemas['ExamTestListItemDto'];
export type Intro = Schemas['ExamTestIntroDto'];
export type Result = Schemas['ExamResultViewDto'];
export type Review = Schemas['ExamReviewViewDto'];
export type ReviewQuestion = Schemas['ExamReviewQuestionDto'];
export type HistoryItem = Schemas['ExamHistoryItemDto'];
type Skill = Section['skill'];

export const meta = { requestId: 'r', timestamp: '2026-12-07T02:00:00.000Z' };
/** `startedAt` of the default attempt. */
export const STARTED_AT = '2026-12-07T02:00:00.000Z';
export const ok = (data: unknown, status = 200, extraMeta: object = {}) =>
  new Response(JSON.stringify({ success: true, data, meta: { ...meta, ...extraMeta } }), { status });
export const fail = (status: number, code: string, details?: object) =>
  new Response(JSON.stringify({ success: false, error: { code, message: 'x', ...(details && { details }) }, meta }), { status });

const iso = (ms: number) => new Date(ms).toISOString();

export const media = (mediaId: number, kind: Media['kind'] = 'audio', over: Partial<Media> = {}): Media => ({
  mediaId,
  kind,
  mimeType: kind === 'audio' ? 'audio/mpeg' : 'image/png',
  durationMs: kind === 'audio' ? 600_000 : null,
  ...over,
});

/** `q<n>`; mcq gets options a/b/c, arrange_sentence tokens t1..t3, the other types nothing to render. */
export function question(n: number, type: Question['type'] = 'mcq', over: Partial<Question> = {}): Question {
  const answers =
    type === 'mcq'
      ? { options: [{ id: 'a', text: '苹果' }, { id: 'b', text: '香蕉' }, { id: 'c', text: '西瓜' }] }
      : type === 'arrange_sentence'
        ? { tokens: [{ id: 't1', text: '喝' }, { id: 't2', text: '我' }, { id: 't3', text: '茶' }] }
        : {};
  return { key: `q${n}`, orderIndex: n, type, skill: 'reading', content: `Câu hỏi ${n}`, answers, audio: null, image: null, ...over };
}

export const group = (key: string, questions: Question[], over: Partial<Group> = {}): Group => ({
  key,
  orderIndex: Number(key.split('g')[1] ?? 1),
  title: null,
  instruction: null,
  content: null,
  audio: null,
  image: null,
  questions,
  ...over,
});

/** `audio` is a key only when given (Q387: Listening sections with one mp3). */
export const section = (orderIndex: number, skill: Skill, groups: Group[], over: Partial<Section> = {}): Section => ({
  key: `s${orderIndex}`,
  orderIndex,
  title: skill === 'listening' ? 'Nghe' : 'Đọc',
  instruction: null,
  skill,
  groups,
  ...over,
});

/**
 * The default paper: s1 Listening with section audio 501 (q1 mcq, q2 true_false); s2 Reading with a
 * group image 601 (q3 fill_blank, q4 arrange_sentence, q5 `writing` = a type the exam cannot answer).
 */
export const examSections = (): Section[] => [
  section(1, 'listening', [group('s1-g1', [question(1, 'mcq', { skill: 'listening' }), question(2, 'true_false', { skill: 'listening' })])], {
    audio: media(501),
  }),
  section(2, 'reading', [
    group('s2-g1', [question(3, 'fill_blank'), question(4, 'arrange_sentence'), question(5, 'writing', { skill: 'writing' })], {
      image: media(601, 'image', { altText: 'Một tách trà' }),
    }),
  ]),
];

export const answerRow = (questionKey: string, answer: AnswerRow['answer'], over: Partial<AnswerRow> = {}): AnswerRow => ({
  questionKey,
  answer,
  isFlagged: false,
  version: 1,
  answeredAt: answer === null ? null : STARTED_AT,
  lastSavedAt: STARTED_AT,
  ...over,
});

/** A 40-minute attempt (id 41, test 11) read at the moment it started. */
export function attemptView(over: Partial<AttemptView> = {}): AttemptView {
  const sections = over.sections ?? examSections();
  return {
    id: 41,
    testId: 11,
    status: 'in_progress',
    startedAt: STARTED_AT,
    expiresAt: '2026-12-07T02:40:00.000Z',
    serverNow: STARTED_AT,
    remainingSeconds: 2400,
    maxScore: 100 * sections.length,
    questionCount: sections.flatMap((item) => item.groups).flatMap((item) => item.questions).length,
    test: { title: 'Đề thi thử HSK 1 - số 1', instruction: null, levelCode: 'HSK1', durationMinutes: 40, passScore: 120 },
    sections,
    answers: [],
    ...over,
  };
}

export const answerSave = (row: AnswerRow, over: Partial<Schemas['ExamAnswerSaveViewDto']> = {}): Schemas['ExamAnswerSaveViewDto'] => ({
  ...row,
  serverNow: STARTED_AT,
  remainingSeconds: 2400,
  ...over,
});

export const testListItem = (over: Partial<ListItem> = {}): ListItem => ({
  testId: 11,
  title: 'Đề thi thử HSK 1 - số 1',
  levelCode: 'HSK1',
  duration: 40,
  questionCount: 5,
  skills: ['listening', 'reading'],
  status: 'not_started',
  activeAttempt: null,
  latestAttempt: null,
  ...over,
});

export const testIntro = (over: Partial<Intro> = {}): Intro => ({
  id: 11,
  title: 'Đề thi thử HSK 1 - số 1',
  instruction: null,
  levelCode: 'HSK1',
  durationMinutes: 40,
  questionCount: 5,
  sectionCount: 2,
  maxScore: 200,
  passScore: 120,
  sections: [
    { orderIndex: 1, title: 'Nghe', skill: 'listening', questionCount: 2, maxScore: 100 },
    { orderIndex: 2, title: 'Đọc', skill: 'reading', questionCount: 3, maxScore: 100 },
  ],
  activeAttempt: null,
  ...over,
});

export const submitView = (over: Partial<Schemas['ExamSubmitViewDto']> = {}): Schemas['ExamSubmitViewDto'] => ({
  id: 41,
  status: 'submitted',
  submittedAt: '2026-12-07T02:10:00.000Z',
  serverNow: '2026-12-07T02:10:00.000Z',
  answeredCount: 0,
  unansweredCount: 5,
  flaggedCount: 0,
  replayed: false,
  ...over,
});

/** Relative signed URLs, as the backend signer writes them. */
export const grantsView = (mediaIds: number[] = [501, 601], over: Partial<Schemas['ExamMediaGrantsDto']> = {}): Schemas['ExamMediaGrantsDto'] => ({
  grants: mediaIds.map((mediaId) => ({
    mediaId,
    kind: mediaId === 601 ? 'image' : 'audio',
    url: `/api/v1/media/${mediaId}/content?expires=1796609100&signature=${'ab'.repeat(32)}`,
    expiresAt: '2026-12-07T02:05:00.000Z',
  })),
  unavailable: [],
  ...over,
});

export const resultView = (over: Partial<Result> = {}): Result => ({
  attemptId: 41,
  testId: 11,
  status: 'submitted',
  testTitle: 'Đề thi thử HSK 1 - số 1',
  startedAt: STARTED_AT,
  submittedAt: '2026-12-07T02:10:00.000Z',
  score: 160,
  maxScore: 200,
  passScore: 120,
  passed: true,
  scoringVersion: 'v1',
  gradedAt: '2026-12-07T02:10:01.000Z',
  counts: { answeredCount: 5, correctCount: 4, incorrectCount: 1, unansweredCount: 0 },
  sections: [
    { key: 's1', title: 'Nghe', skill: 'listening', questionCount: 2, correctCount: 2, score: 100, maxScore: 100 },
    { key: 's2', title: 'Đọc', skill: 'reading', questionCount: 3, correctCount: 2, score: 60, maxScore: 100 },
  ],
  skills: [
    { skill: 'listening', score: 100, maxScore: 100 },
    { skill: 'reading', score: 60, maxScore: 100 },
  ],
  weakAreas: [{ slug: 'tu-vung-do-an', name: 'Từ vựng đồ ăn', answered: 3, correct: 1, accuracy: 33.3, level: 'weak' }],
  ...over,
});

/** The answer key of the fixture questions: `a`, true, 茶 (or 茶水), 我喝茶. */
const ANSWER_KEYS: Partial<Record<Question['type'], ReviewQuestion['correctAnswer']>> = {
  mcq: { optionId: 'a' },
  true_false: { value: true },
  fill_blank: { acceptedTexts: ['茶', '茶水'], caseSensitive: false },
  arrange_sentence: { tokenIds: ['t2', 't1', 't3'] },
};

function isRight(type: Question['type'], answer: ReviewQuestion['learnerAnswer']): boolean {
  const key = ANSWER_KEYS[type];
  if (!answer || !key) return false;
  if ('choice' in answer) return answer.choice === key.optionId;
  if ('value' in answer) return answer.value === key.value;
  if ('text' in answer) return Array.isArray(key.acceptedTexts) && key.acceptedTexts.includes(answer.text);
  return JSON.stringify(answer.order) === JSON.stringify(key.tokenIds);
}

/** `question(n, type)` as the review serves it: unanswered, in group `s1-g1`, with the key of its type. */
export function reviewQuestion(n: number, type: Question['type'] = 'mcq', over: Partial<ReviewQuestion> = {}): ReviewQuestion {
  const learnerAnswer = over.learnerAnswer ?? null;
  return {
    ...question(n, type),
    sectionKey: 's1',
    groupKey: 's1-g1',
    learnerAnswer,
    correctAnswer: ANSWER_KEYS[type] ?? {},
    explanation: null,
    isCorrect: isRight(type, learnerAnswer),
    isFlagged: false,
    groupMedia: { audio: null, image: null },
    ...over,
  };
}

/** The review questions of a paper, in snapshot order, graded against the saved rows. */
export const reviewQuestions = (sections: Section[] = examSections(), rows: AnswerRow[] = []): ReviewQuestion[] =>
  sections.flatMap((part) =>
    part.groups.flatMap((item) =>
      item.questions.map((entry) => {
        const row = rows.find((saved) => saved.questionKey === entry.key);
        return reviewQuestion(entry.orderIndex, entry.type, {
          ...entry,
          sectionKey: part.key,
          groupKey: item.key,
          learnerAnswer: row?.answer ?? null,
          isFlagged: row?.isFlagged ?? false,
          groupMedia: { audio: item.audio, image: item.image },
        });
      }),
    ),
  );

export const reviewView = (over: Partial<Review> = {}): Review => ({
  attemptId: 41,
  status: 'submitted',
  testTitle: 'Đề thi thử HSK 1 - số 1',
  startedAt: STARTED_AT,
  submittedAt: '2026-12-07T02:10:00.000Z',
  questions: reviewQuestions(),
  ...over,
});

export const historyItem = (over: Partial<HistoryItem> = {}): HistoryItem => ({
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
  ...over,
});

export type ExamCall = {
  method: string;
  path: string;
  body: unknown;
  /** From the JSON body (exam routes take no Idempotency-Key header). */
  idempotencyKey: string | null;
  /** `undefined`: the body has no such field. */
  expectedVersion: number | null | undefined;
};
export type ExamFailure = 'network' | { status: number; code: string; details?: object };
type Reply = Response | Error | Promise<Response> | undefined;

export type ExamServerOptions = {
  attemptId?: number;
  testId?: number;
  sections?: Section[];
  /** Rows already saved when the test begins. */
  answers?: AnswerRow[];
  durationMinutes?: number;
  /** Server time already spent on the attempt when the test begins. */
  elapsedSeconds?: number;
  /** false: no attempt exists yet; the first POST start creates it (201). */
  started?: boolean;
  status?: AttemptStatus;
  /** `GET /ai/status`; without it the account has no AI chat (chat-spec §1.3). */
  ai?: object;
  /** Replaces the one-item list derived from the attempt state. */
  tests?: ListItem[];
  /** Replaces the intro derived from the attempt state. */
  intro?: Intro;
  result?: Partial<Result>;
  /** Over the review derived from the sections and the saved rows. */
  review?: Partial<Review>;
  /** Replaces the history derived from the attempt state (one row once it is over, none before). */
  history?: HistoryItem[];
  /** Media ids `media-grants` reports as no longer usable. */
  unavailable?: number[];
  /** Answers a call itself (a Response, a pending Promise, an Error to throw) or leaves it to the server. */
  route?: (call: ExamCall) => Reply;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GRACE_MS = 5_000;
const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

/** `details.field` of `EXAM_ANSWER_INVALID`, or null when the answer fits the question type. */
function invalidField(target: Question, answer: unknown): string | null {
  if (answer === null) return null;
  if (!isObject(answer) || Object.keys(answer).length !== 1) return 'answer';
  if (target.type === 'mcq') return target.answers.options?.some((item) => item.id === answer.choice) ? null : 'answer.choice';
  if (target.type === 'true_false') return typeof answer.value === 'boolean' ? null : 'answer.value';
  if (target.type === 'fill_blank') {
    const length = typeof answer.text === 'string' ? [...answer.text.normalize('NFC').trim()].length : 0;
    return length >= 1 && length <= 200 ? null : 'answer.text';
  }
  if (target.type === 'arrange_sentence') {
    const ids = (target.answers.tokens ?? []).map((item) => item.id).sort();
    return Array.isArray(answer.order) && JSON.stringify([...answer.order].sort()) === JSON.stringify(ids) ? null : 'answer.order';
  }
  return 'answer';
}

/**
 * One attempt of one test behind `request(path, init)` (the `AuthSession.request` signature, so the
 * server itself can be passed where a session is expected). Routes: GET /exam/tests, GET
 * /exam/tests/:id, POST /exam/tests/:id/attempts, GET /exam/attempts/:id, PUT
 * /exam/attempts/:id/answers/:questionKey, POST /exam/attempts/:id/submit, GET
 * /exam/attempts/:id/media-grants, GET /exam/attempts/:id/result, GET /exam/attempts/:id/review, GET
 * /exam/attempts (history). It follows the backend rules the
 * screens depend on: versions, key replay, the 5 s grace, lazy timeout, 409 codes with `details`.
 */
export function examServer(options: ExamServerOptions = {}) {
  const sections = options.sections ?? examSections();
  const questions = sections.flatMap((item) => item.groups).flatMap((item) => item.questions);
  const testId = options.testId ?? 11;
  const durationMinutes = options.durationMinutes ?? 40;
  const calls: ExamCall[] = [];
  const queued: { failure: ExamFailure; when: (call: ExamCall) => boolean }[] = [];
  const rows = new Map((options.answers ?? []).map((row) => [row.questionKey, row]));
  const startKeys = new Set<string>();
  const saveKeys = new Map<string, string>();
  const submitKeys = new Map<string, object>();
  const state = {
    id: options.attemptId ?? 41,
    exists: options.started ?? true,
    status: options.status ?? ('in_progress' as AttemptStatus),
    startedAt: Date.parse(STARTED_AT),
    now: Date.parse(STARTED_AT) + (options.elapsedSeconds ?? 0) * 1000,
    submittedAt: null as number | null,
  };

  const expiresAt = () => state.startedAt + durationMinutes * 60_000;
  const remaining = () => (state.status === 'in_progress' ? Math.max(0, Math.floor((expiresAt() - state.now) / 1000)) : 0);
  const live = () => state.exists && state.status === 'in_progress' && state.now < expiresAt();
  const pastGrace = () => state.status === 'in_progress' && state.now >= expiresAt() + GRACE_MS;
  const timeOut = () => {
    state.status = 'timed_out';
    state.submittedAt = expiresAt();
  };
  const answered = () => [...rows.values()].filter((row) => row.answer !== null).length;
  const clock = () => ({ serverNow: iso(state.now), remainingSeconds: remaining() });

  const view = (): AttemptView => ({
    ...attemptView({ sections }),
    id: state.id,
    testId,
    status: state.status,
    startedAt: iso(state.startedAt),
    expiresAt: iso(expiresAt()),
    ...clock(),
    test: { title: 'Đề thi thử HSK 1 - số 1', instruction: null, levelCode: 'HSK1', durationMinutes, passScore: 120 },
    answers: [...rows.values()],
  });

  const listItem = (): ListItem => {
    const finished = state.exists && (state.status === 'submitted' || state.status === 'timed_out');
    return testListItem({
      testId,
      duration: durationMinutes,
      questionCount: questions.length,
      status: live() ? 'in_progress' : finished ? 'done' : 'not_started',
      activeAttempt: live() ? { attemptId: state.id, expiresAt: iso(expiresAt()) } : null,
      latestAttempt: finished
        ? { attemptId: state.id, status: state.status === 'submitted' ? 'submitted' : 'timed_out', score: 160, maxScore: 200, submittedAt: iso(state.submittedAt ?? state.now), resultAvailable: true }
        : null,
    });
  };

  const closed = () => fail(409, 'EXAM_ATTEMPT_CLOSED', { status: state.status });
  /** The gate of every write: null when the attempt still takes it. */
  function refused(): Response | null {
    if (state.status !== 'in_progress') return closed();
    if (!pastGrace()) return null;
    timeOut();
    return fail(409, 'EXAM_ATTEMPT_EXPIRED');
  }

  function start(body: unknown): Response {
    if (!isObject(body) || Object.keys(body).join() !== 'idempotencyKey' || !UUID.test(String(body.idempotencyKey))) return fail(400, 'REQUEST_VALIDATION_FAILED');
    const key = String(body.idempotencyKey);
    if (startKeys.has(key) || live()) return ok(view());
    state.id += state.exists ? 1 : 0;
    Object.assign(state, { exists: true, status: 'in_progress', startedAt: state.now, submittedAt: null });
    rows.clear();
    startKeys.add(key);
    return ok(view(), 201);
  }

  function save(questionKey: string, body: unknown): Response {
    const stop = refused();
    if (stop) return stop;
    const target = questions.find((item) => item.key === questionKey);
    if (!target) return fail(404, 'EXAM_QUESTION_NOT_FOUND');
    const allowed = ['answer', 'isFlagged', 'expectedVersion', 'idempotencyKey', 'clientElapsedMs'];
    const version = isObject(body) ? body.expectedVersion : undefined;
    if (
      !isObject(body) ||
      Object.keys(body).some((key) => !allowed.includes(key)) ||
      typeof body.isFlagged !== 'boolean' ||
      !(version === null || (Number.isInteger(version) && Number(version) >= 1)) ||
      !UUID.test(String(body.idempotencyKey))
    ) {
      return fail(400, 'REQUEST_VALIDATION_FAILED');
    }
    if (!('answer' in body)) return fail(400, 'EXAM_ANSWER_INVALID', { field: 'answer' });
    const key = String(body.idempotencyKey);
    const hash = JSON.stringify([questionKey, body.answer, body.isFlagged, version]);
    const current = rows.get(questionKey);
    if (startKeys.has(key) || submitKeys.has(key) || (saveKeys.has(key) && saveKeys.get(key) !== hash)) return fail(409, 'EXAM_IDEMPOTENCY_KEY_REUSED');
    // A replay answers the row as it is now: no new version.
    if (saveKeys.has(key) && current) return ok({ ...current, ...clock() });
    const field = invalidField(target, body.answer);
    if (field) return fail(400, 'EXAM_ANSWER_INVALID', { field });
    if ((current?.version ?? null) !== version) return fail(409, 'EXAM_ANSWER_VERSION_CONFLICT', { current: current ?? null });
    const answer = isObject(body.answer) && typeof body.answer.text === 'string' ? { text: body.answer.text.normalize('NFC').trim() } : (body.answer as AnswerRow['answer']);
    const row: AnswerRow = {
      questionKey,
      answer,
      isFlagged: body.isFlagged,
      version: (current?.version ?? 0) + 1,
      answeredAt: answer === null ? (current?.answeredAt ?? null) : (current?.answeredAt ?? iso(state.now)),
      lastSavedAt: iso(state.now),
    };
    rows.set(questionKey, row);
    saveKeys.set(key, hash);
    return ok({ ...row, ...clock() });
  }

  function submit(body: unknown): Response {
    if (!isObject(body) || Object.keys(body).join() !== 'idempotencyKey' || !UUID.test(String(body.idempotencyKey))) return fail(400, 'REQUEST_VALIDATION_FAILED');
    const key = String(body.idempotencyKey);
    const done = submitKeys.get(key);
    if (done) return ok({ ...done, serverNow: iso(state.now), replayed: true });
    if (startKeys.has(key) || saveKeys.has(key)) return fail(409, 'EXAM_IDEMPOTENCY_KEY_REUSED');
    if (state.status === 'submitted') return fail(409, 'EXAM_ATTEMPT_ALREADY_SUBMITTED', { status: 'submitted' });
    const stop = refused();
    if (stop) return stop;
    state.status = 'submitted';
    state.submittedAt = state.now;
    const reply = {
      id: state.id,
      status: 'submitted',
      submittedAt: iso(state.now),
      answeredCount: answered(),
      unansweredCount: questions.length - answered(),
      flaggedCount: [...rows.values()].filter((row) => row.isFlagged).length,
    };
    submitKeys.set(key, reply);
    return ok({ ...reply, serverNow: iso(state.now), replayed: false });
  }

  function grants(): Response {
    if (state.status === 'invalidated') return closed();
    // Read-only route: it refuses an overdue attempt but does not time it out.
    if (pastGrace()) return fail(409, 'EXAM_ATTEMPT_EXPIRED');
    const groups = sections.flatMap((item) => item.groups);
    const all = [...sections.map((item) => item.audio), ...groups.flatMap((item) => [item.audio, item.image]), ...questions.flatMap((item) => [item.audio, item.image])];
    const usable = new Map(all.flatMap((item) => (item && !options.unavailable?.includes(item.mediaId) ? [[item.mediaId, item.kind] as const] : [])));
    const ttl = state.status === 'in_progress' ? Math.max(1, Math.min(remaining() + 60, 300)) : 300;
    const expires = state.now + ttl * 1000;
    return ok({
      grants: [...usable].sort(([a], [b]) => a - b).map(([mediaId, kind]) => ({
        mediaId,
        kind,
        url: `/api/v1/media/${mediaId}/content?expires=${Math.floor(expires / 1000)}&signature=${'ab'.repeat(32)}`,
        expiresAt: iso(expires),
      })),
      unavailable: options.unavailable ?? [],
    });
  }

  function result(): Response {
    if (state.status === 'invalidated') return closed();
    if (pastGrace()) timeOut();
    if (state.status === 'in_progress') return fail(409, 'EXAM_ATTEMPT_NOT_TERMINAL');
    return ok(
      resultView({
        attemptId: state.id,
        testId,
        status: state.status === 'submitted' ? 'submitted' : 'timed_out',
        startedAt: iso(state.startedAt),
        submittedAt: iso(state.submittedAt ?? state.now),
        gradedAt: iso(state.now),
        ...options.result,
      }),
    );
  }

  function review(): Response {
    if (state.status === 'invalidated') return closed();
    if (pastGrace()) timeOut();
    if (state.status === 'in_progress') return fail(409, 'EXAM_ATTEMPT_NOT_TERMINAL');
    return ok(
      reviewView({
        attemptId: state.id,
        status: state.status === 'submitted' ? 'submitted' : 'timed_out',
        startedAt: iso(state.startedAt),
        submittedAt: iso(state.submittedAt ?? state.now),
        questions: reviewQuestions(sections, [...rows.values()]),
        ...options.review,
      }),
    );
  }

  /** Never writes: an overdue attempt is listed as `timed_out` without being closed. */
  function history(query: string): Response {
    const params = new Map(query.split('&').map((pair) => pair.split('=').map(decodeURIComponent) as [string, string]));
    const page = Number(params.get('page') ?? 1);
    const limit = Number(params.get('limit') ?? 20);
    const levelCode = params.get('levelCode');
    if (!(limit >= 1 && limit <= 50) || (levelCode !== undefined && !/^HSK([1-6]|7_9)$/.test(levelCode))) return fail(400, 'REQUEST_VALIDATION_FAILED');
    const over = state.exists && (state.status === 'submitted' || state.status === 'timed_out' || pastGrace());
    const own = over ? [historyItem({ attemptId: state.id, testId, status: state.status === 'submitted' ? 'submitted' : 'timed_out', finishedAt: iso(state.submittedAt ?? expiresAt()) })] : [];
    const found = (options.history ?? own).filter((item) => levelCode === undefined || item.levelCode === levelCode);
    return ok(found.slice((page - 1) * limit, page * limit), 200, { pagination: { page, limit, total: found.length, totalPages: Math.ceil(found.length / limit) } });
  }

  function answer({ method, path, body }: ExamCall): Response {
    const [pathname, query = ''] = path.split('?');
    if (method === 'GET' && pathname === '/exam/tests') {
      const params = new Map(query.split('&').map((pair) => pair.split('=').map(decodeURIComponent) as [string, string]));
      const page = Number(params.get('page') ?? 1);
      const found = (options.tests ?? [listItem()]).filter(
        (item) => (!params.has('levelCode') || item.levelCode === params.get('levelCode')) && (!params.has('skill') || item.skills.some((skill) => skill === params.get('skill'))),
      );
      const limit = Number(params.get('limit') ?? 20);
      return ok(found.slice((page - 1) * limit, page * limit), 200, { pagination: { page, limit, total: found.length, totalPages: Math.ceil(found.length / limit) } });
    }
    const test = /^\/exam\/tests\/(\d+)(\/attempts)?$/.exec(pathname);
    if (test) {
      if (Number(test[1]) !== testId) return fail(404, 'EXAM_TEST_NOT_FOUND');
      if (method === 'POST' && test[2]) return start(body);
      if (method === 'GET' && !test[2]) {
        return ok(
          options.intro ??
            testIntro({
              id: testId,
              durationMinutes,
              questionCount: questions.length,
              activeAttempt: live() ? { id: state.id, startedAt: iso(state.startedAt), expiresAt: iso(expiresAt()), answeredCount: answered(), questionCount: questions.length } : null,
            }),
        );
      }
    }
    if (method === 'GET' && pathname === '/exam/attempts') return history(query);
    const attempt = /^\/exam\/attempts\/(\d+)(?:\/(submit|media-grants|result|review|answers\/([^/]+)))?$/.exec(pathname);
    if (attempt) {
      if (!state.exists || Number(attempt[1]) !== state.id) return fail(404, 'EXAM_ATTEMPT_NOT_FOUND');
      if (method === 'PUT' && attempt[3]) return save(attempt[3], body);
      if (method === 'POST' && attempt[2] === 'submit') return submit(body);
      if (method === 'GET' && attempt[2] === 'media-grants') return grants();
      if (method === 'GET' && attempt[2] === 'result') return result();
      if (method === 'GET' && attempt[2] === 'review') return review();
      if (method === 'GET' && !attempt[2]) {
        if (pastGrace()) timeOut();
        return ok(view());
      }
    }
    if (method === 'GET' && path === '/ai/status') return ok(options.ai ?? { available: false });
    throw new Error(`unexpected ${method} ${path}`);
  }

  const request = jest.fn(async (path: string, init?: RequestInit) => {
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    const call: ExamCall = {
      method: init?.method ?? 'GET',
      path,
      body,
      idempotencyKey: isObject(body) && typeof body.idempotencyKey === 'string' ? body.idempotencyKey : null,
      expectedVersion: isObject(body) && 'expectedVersion' in body ? (body.expectedVersion as number | null) : undefined,
    };
    calls.push(call);
    const index = queued.findIndex((item) => item.when(call));
    if (index >= 0) {
      const [{ failure }] = queued.splice(index, 1);
      if (failure === 'network') throw new NetworkError();
      return fail(failure.status, failure.code, failure.details);
    }
    const given = options.route?.(call);
    if (given instanceof Error) throw given;
    return given ?? answer(call);
  });

  const of = (method: string, pattern: RegExp) => calls.filter((call) => call.method === method && pattern.test(call.path.split('?')[0]));
  return {
    request,
    calls,
    /** The next call (the next one `when` accepts) fails once, before it reaches the server: nothing is written. */
    failNext: (failure: ExamFailure, when: (call: ExamCall) => boolean = () => true) => void queued.push({ failure, when }),
    /** Moves the server clock forward. */
    advance: (seconds: number) => void (state.now += seconds * 1000),
    /** Puts the clock 1 s past the 5 s grace; the status changes on the next request that touches the attempt, as on the backend. */
    expire: () => void (state.now = Math.max(state.now, expiresAt() + GRACE_MS + 1000)),
    /** Ends the attempt at once, as another device or an admin would. */
    close: (status: Exclude<AttemptStatus, 'in_progress'>) => {
      state.status = status;
      state.submittedAt = state.now;
    },
    /** Another device saved this question: version + 1 (a new row starts at 1). Returns the winning row. */
    bump: (questionKey: string, answer: AnswerRow['answer'] = rows.get(questionKey)?.answer ?? null) => {
      const current = rows.get(questionKey);
      const row = answerRow(questionKey, answer, { isFlagged: current?.isFlagged ?? false, version: (current?.version ?? 0) + 1, lastSavedAt: iso(state.now) });
      rows.set(questionKey, row);
      return row;
    },
    status: () => state.status,
    attemptId: () => state.id,
    serverNow: () => iso(state.now),
    row: (questionKey: string) => rows.get(questionKey),
    view,
    lists: () => of('GET', /^\/exam\/tests$/),
    intros: () => of('GET', /^\/exam\/tests\/\d+$/),
    starts: () => of('POST', /\/attempts$/),
    reads: () => of('GET', /^\/exam\/attempts\/\d+$/),
    saves: () => of('PUT', /\/answers\/[^/]+$/),
    submits: () => of('POST', /\/submit$/),
    grantReads: () => of('GET', /\/media-grants$/),
    results: () => of('GET', /\/result$/),
    reviews: () => of('GET', /\/review$/),
    histories: () => of('GET', /^\/exam\/attempts$/),
  };
}
