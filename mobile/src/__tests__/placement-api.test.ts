/** The A.6b calls and how the screens read a failure (M7.7c Pha A). */
import { ApiError, NetworkError, SessionExpiredError } from '../auth/session';
import { ContractError } from '../api/client';
import { abandonPlacement, answerPlacement, currentPlacement, placementFailure, startPlacement } from '../placement/placement-api';
import {
  buildPlacementAnswer,
  EMPTY_DRAFT,
  newIdempotencyKey,
  placementOptions,
  placementProgress,
  placementPrompt,
} from '../placement/placement-model';

const meta = { requestId: 'r', timestamp: '2026-12-04T00:00:00.000Z' };
const ok = (data: unknown, status = 200) => new Response(JSON.stringify({ success: true, data, meta }), { status });
const fail = (status: number, code: string) =>
  new Response(JSON.stringify({ success: false, error: { code, message: code }, meta }), { status });
const question = {
  key: 'q1',
  index: 1,
  type: 'mcq' as const,
  skill: 'reading' as const,
  content: '我___茶。',
  answers: { options: [{ id: 'o1', text: '喝' }, { id: 'o2', text: '看' }] },
  image: null,
};
const view = {
  id: 7,
  status: 'in_progress',
  startedAt: meta.timestamp,
  expiresAt: meta.timestamp,
  serverNow: meta.timestamp,
  answeredCount: 0,
  maxQuestions: 20,
  question,
};
const KEY = '6f1b7e0a-2c41-4a57-9d0e-8b3f5a1c2d4e';

function fakeSession(response: () => Response | Promise<Response>) {
  return { request: jest.fn(async (_path: string, _init?: RequestInit) => response()) };
}
const sent = (session: ReturnType<typeof fakeSession>) => {
  const [path, init] = session.request.mock.calls[0] ?? [];
  return [init?.method ?? 'GET', path, init?.body === undefined ? undefined : JSON.parse(String(init.body))];
};

describe('placement calls', () => {
  it('creates or resumes with the caller’s key', async () => {
    const session = fakeSession(() => ok(view, 201));
    await expect(startPlacement(session, KEY)).resolves.toMatchObject({ id: 7 });
    expect(sent(session)).toEqual(['POST', '/onboarding/placements', { idempotencyKey: KEY }]);
  });

  it('reads the attempt in progress', async () => {
    const session = fakeSession(() => ok(null));
    await expect(currentPlacement(session)).resolves.toBeNull();
    expect(sent(session)).toEqual(['GET', '/onboarding/placements/current', undefined]);
  });

  it('sends one answer to the pending question', async () => {
    const session = fakeSession(() => ok({ id: 7, accepted: true, replayed: false, answeredCount: 1, status: 'in_progress', nextQuestion: question }));
    await answerPlacement(session, 7, { questionKey: 'q1', answer: { choice: 'o1' }, idempotencyKey: KEY });
    expect(sent(session)).toEqual(['POST', '/onboarding/placements/7/answers', { questionKey: 'q1', answer: { choice: 'o1' }, idempotencyKey: KEY }]);
  });

  it('abandons with an empty body', async () => {
    const session = fakeSession(() => ok({ id: 7, status: 'abandoned' }));
    await abandonPlacement(session, 7);
    expect(sent(session)).toEqual(['POST', '/onboarding/placements/7/abandon', {}]);
  });

  it('turns a response with an answer key into a contract error', async () => {
    const session = fakeSession(() => ok({ ...view, question: { ...question, correctAnswer: { optionId: 'o1' } } }));
    await expect(startPlacement(session, KEY)).rejects.toBeInstanceOf(ContractError);
  });

  it.each([
    [409, 'PLACEMENT_QUESTION_MISMATCH', 'conflict'],
    [409, 'PLACEMENT_NOT_IN_PROGRESS', 'conflict'],
    [409, 'PLACEMENT_EXPIRED', 'conflict'],
    [409, 'PLACEMENT_BANK_UNAVAILABLE', 'conflict'],
    [409, 'IDEMPOTENCY_KEY_REUSED', 'conflict'],
    [400, 'PLACEMENT_ANSWER_INVALID', 'rejected'],
    [422, 'UNPROCESSABLE', 'rejected'],
    [404, 'PLACEMENT_DISABLED', 'unavailable'],
    [404, 'PLACEMENT_NOT_FOUND', 'unavailable'],
    [429, 'RATE_LIMITED', 'rate_limited'],
    [500, 'INTERNAL', 'retry'],
    [403, 'CONSENT_REQUIRED', 'consent'],
  ])('reads %s %s as "%s"', async (status, code, reason) => {
    const error = await startPlacement(fakeSession(() => fail(status, code)), KEY).catch((thrown: unknown) => thrown);
    expect(placementFailure(error)).toEqual({ reason, code });
  });

  it.each([
    ['no network', new NetworkError(), 'retry'],
    ['an unreadable answer', new ContractError('/x'), 'retry'],
    ['an ended session', new SessionExpiredError(), 'auth'],
    ['a 401', new ApiError(401, null), 'auth'],
  ])('reads %s as "%s"', (_name, error, reason) => {
    expect(placementFailure(error)).toEqual({ reason, code: null });
  });
});

describe('placement answers (web placement-model)', () => {
  const trueFalse = { ...question, type: 'true_false' as const, answers: {} };
  const fill = { ...question, type: 'fill_blank' as const, answers: {} };
  const arrange = { ...question, type: 'arrange_sentence' as const, answers: { tokens: [{ id: 't1', text: '我' }, { id: 't2', text: '好' }] } };

  it('builds the A.9d shape of each type', () => {
    expect(buildPlacementAnswer(question, { ...EMPTY_DRAFT, choice: 'o2' })).toEqual({ answer: { choice: 'o2' } });
    expect(buildPlacementAnswer(trueFalse, { ...EMPTY_DRAFT, choice: 'false' })).toEqual({ answer: { value: false } });
    expect(buildPlacementAnswer(fill, { ...EMPTY_DRAFT, text: '  喝 ' })).toEqual({ answer: { text: '喝' } });
    expect(buildPlacementAnswer(arrange, { ...EMPTY_DRAFT, order: ['t2', 't1'] })).toEqual({ answer: { order: ['t2', 't1'] } });
  });

  it('says what is missing instead of sending', () => {
    expect(buildPlacementAnswer(question, EMPTY_DRAFT)).toEqual({ error: 'Hãy chọn một đáp án.' });
    expect(buildPlacementAnswer(fill, { ...EMPTY_DRAFT, text: '   ' })).toEqual({ error: 'Hãy nhập câu trả lời.' });
    expect(buildPlacementAnswer(fill, { ...EMPTY_DRAFT, text: '好'.repeat(201) })).toEqual({ error: 'Câu trả lời tối đa 200 ký tự.' });
    expect(buildPlacementAnswer(arrange, { ...EMPTY_DRAFT, order: ['t1'] })).toEqual({ error: 'Hãy ghép đủ các từ.' });
    expect(buildPlacementAnswer({ ...question, type: 'speaking' }, EMPTY_DRAFT)).toEqual({ error: 'Dạng câu này chưa hỗ trợ trong bài xếp trình độ.' });
  });

  it('labels a question like the web', () => {
    expect(placementOptions(trueFalse)).toEqual([{ id: 'true', text: 'Đúng' }, { id: 'false', text: 'Sai' }]);
    expect(placementPrompt('arrange_sentence')).toBe('Sắp xếp thành câu đúng');
    expect(placementPrompt('mcq')).toBe('Chọn đáp án đúng');
    expect(placementProgress(3, 20)).toBe('Câu 3 · tối đa 20 câu');
  });

  it('makes a new UUID v4 for every write', () => {
    const keys = new Set(Array.from({ length: 200 }, newIdempotencyKey));
    expect(keys.size).toBe(200);
    for (const key of keys) expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
