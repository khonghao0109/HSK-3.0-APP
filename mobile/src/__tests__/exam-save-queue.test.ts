/** Autosave queue of the exam room (web exam-save-queue.ts, single PUT only), M7.7c Pha E. */
import { ApiError, NetworkError } from '../auth/session';
import {
  classifySaveError,
  createExamSaveQueue,
  type ExamHaltReason,
  type ExamSaveQueueInput,
  type ExamSaveReply,
  type ExamSaveRequest,
  type ExamSavedRow,
} from '../exam/exam-save-queue';

type Answer = { choice: string } | null;
type Call = {
  questionKey: string;
  request: ExamSaveRequest<Answer>;
  resolve: (reply: ExamSaveReply) => void;
  reject: (error: unknown) => void;
};

const apiError = (status: number, code: string, details?: unknown) =>
  Object.assign(new Error('api'), { status, code, details });
const networkError = () => Object.assign(new Error('offline'), { name: 'NetworkError' });
const choice = (value: string) => ({ answer: { choice: value }, isFlagged: false });
const settle = async () => {
  for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
};

function harness(options: Partial<ExamSaveQueueInput<Answer>> = {}) {
  const calls: Call[] = [];
  const events = {
    changes: 0,
    remaining: [] as number[],
    conflicts: [] as [string, ExamSavedRow<Answer> | null][],
    rejected: [] as [string, { status: number; code: string | null }][],
    halts: [] as [ExamHaltReason, string[]][],
  };
  let keys = 0;
  const queue = createExamSaveQueue<Answer>({
    send: (questionKey, request) =>
      new Promise<ExamSaveReply>((resolve, reject) => {
        calls.push({ questionKey, request, resolve, reject });
      }),
    newKey: () => {
      keys += 1;
      return `key-${String(keys)}`;
    },
    onChange: () => {
      events.changes += 1;
    },
    onRemainingSeconds: (seconds) => events.remaining.push(seconds),
    onConflict: (questionKey, current) => events.conflicts.push([questionKey, current]),
    onRejected: (questionKey, failure) => events.rejected.push([questionKey, failure]),
    onHalt: (reason, unsentKeys) => events.halts.push([reason, unsentKeys]),
    ...options,
  });
  const call = (index: number): Call => {
    const found = calls[index];
    if (found === undefined) throw new Error(`no request #${String(index)}`);
    return found;
  };
  return { queue, calls, call, events };
}

describe('expectedVersion', () => {
  it('is null for a question that has no row yet', async () => {
    const { queue, call } = harness();
    queue.setAnswer('q1', choice('A'));
    await settle();
    expect(call(0).questionKey).toBe('q1');
    expect(call(0).request).toEqual({
      answer: { choice: 'A' },
      isFlagged: false,
      expectedVersion: null,
      idempotencyKey: 'key-1',
    });
  });

  it('is the seeded version for a row loaded with the attempt', async () => {
    const { queue, call } = harness({
      initialRows: [{ questionKey: 'q1', answer: { choice: 'A' }, isFlagged: true, version: 4 }],
    });
    expect(queue.version('q1')).toBe(4);
    expect(queue.status('q1')).toBe('saved');
    queue.setAnswer('q1', choice('B'));
    await settle();
    expect(call(0).request.expectedVersion).toBe(4);
  });

  it('is the last server version afterwards, never 0', async () => {
    const { queue, call } = harness();
    queue.setAnswer('q1', choice('A'));
    await settle();
    call(0).resolve({ version: 1 });
    await settle();
    queue.setAnswer('q1', choice('B'));
    await settle();
    expect(call(1).request.expectedVersion).toBe(1);
    call(1).resolve({ version: 2 });
    await settle();
    queue.setAnswer('q1', { answer: null, isFlagged: false });
    await settle();
    expect(call(2).request.expectedVersion).toBe(2);
    expect(queue.version('q1')).toBe(2);
  });
});

describe('ordering', () => {
  it('keeps one request in flight per question and sends the newest value next', async () => {
    const { queue, calls, call } = harness();
    queue.setAnswer('q1', choice('A'));
    queue.setAnswer('q1', choice('B'));
    await settle();
    queue.setAnswer('q1', choice('C'));
    queue.setAnswer('q1', choice('D'));
    await settle();
    expect(calls).toHaveLength(1);
    call(0).resolve({ version: 1 });
    await settle();
    expect(calls).toHaveLength(2);
    expect(call(1).request.answer).toEqual({ choice: 'D' });
    expect(call(1).request.expectedVersion).toBe(1);
    call(1).resolve({ version: 2 });
    await settle();
    expect(calls).toHaveLength(2);
    expect(queue.summary().pending).toBe(0);
  });

  it('does not make one question wait for another', async () => {
    const { queue, calls } = harness();
    queue.setAnswer('q1', choice('A'));
    queue.setAnswer('q2', choice('B'));
    await settle();
    expect(calls.map((entry) => entry.questionKey)).toEqual(['q1', 'q2']);
  });
});

describe('idempotency key', () => {
  it('changes when the body changes', async () => {
    const { queue, call } = harness();
    queue.setAnswer('q1', choice('A'));
    await settle();
    call(0).resolve({ version: 1 });
    await settle();
    queue.setAnswer('q1', { answer: { choice: 'A' }, isFlagged: true });
    await settle();
    expect(call(0).request.idempotencyKey).toBe('key-1');
    expect(call(1).request.idempotencyKey).toBe('key-2');
  });

  it('stays the same when the same body is retried after a network error', async () => {
    const { queue, calls, call } = harness();
    queue.setAnswer('q1', choice('A'));
    await settle();
    call(0).reject(networkError());
    await settle();
    expect(calls).toHaveLength(1);
    const retry = queue.flush();
    await settle();
    expect(call(1).request).toEqual(call(0).request);
    expect(call(1).request.idempotencyKey).toBe('key-1');
    call(1).resolve({ version: 1 });
    await retry;
  });

  it('replays the unknown-outcome body first, then the newer edit with its own key', async () => {
    const { queue, calls, call } = harness();
    queue.setAnswer('q1', choice('A'));
    await settle();
    call(0).reject(networkError());
    await settle();
    queue.setAnswer('q1', choice('B'));
    await settle();
    expect(call(1).request).toEqual({
      answer: { choice: 'A' },
      isFlagged: false,
      expectedVersion: null,
      idempotencyKey: 'key-1',
    });
    call(1).resolve({ version: 1 });
    await settle();
    expect(call(2).request).toEqual({
      answer: { choice: 'B' },
      isFlagged: false,
      expectedVersion: 1,
      idempotencyKey: 'key-2',
    });
    expect(calls).toHaveLength(3);
  });

  it('defaults to a fresh v4-shaped key per body', async () => {
    const calls: ExamSaveRequest<Answer>[] = [];
    const queue = createExamSaveQueue<Answer>({
      send: (_questionKey, request) => {
        calls.push(request);
        return Promise.resolve({ version: calls.length });
      },
    });
    queue.setAnswer('q1', choice('A'));
    await queue.flush();
    queue.setAnswer('q1', choice('B'));
    await queue.flush();
    expect(calls[0]?.idempotencyKey).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(calls[1]?.idempotencyKey).not.toBe(calls[0]?.idempotencyKey);
  });
});

describe('network failure', () => {
  it('keeps the answer queued and reports it as unsaved and offline', async () => {
    const { queue, call } = harness();
    queue.setAnswer('q1', choice('A'));
    await settle();
    call(0).reject(networkError());
    await settle();
    expect(queue.status('q1')).toBe('unsaved');
    expect(queue.summary()).toEqual({
      status: 'unsaved',
      pending: 1,
      offline: true,
      halted: null,
      unsentKeys: [],
    });
  });

  it('clears the offline state once a save lands', async () => {
    const { queue, call } = harness();
    queue.setAnswer('q1', choice('A'));
    await settle();
    call(0).reject(networkError());
    await settle();
    const retry = queue.flush();
    await settle();
    call(1).resolve({ version: 1 });
    await retry;
    expect(queue.status('q1')).toBe('saved');
    expect(queue.summary()).toEqual({
      status: 'saved',
      pending: 0,
      offline: false,
      halted: null,
      unsentKeys: [],
    });
  });

  it('recognises the session NetworkError', async () => {
    const { queue, call } = harness();
    queue.setAnswer('q1', choice('A'));
    await settle();
    call(0).reject(new NetworkError());
    await settle();
    expect(queue.summary().offline).toBe(true);
    expect(queue.summary().pending).toBe(1);
  });

  it.each([[429], [503]])('keeps the answer and its key after a %i', async (status) => {
    const { queue, call, events } = harness();
    queue.setAnswer('q1', choice('A'));
    await settle();
    call(0).reject(apiError(status, 'ANY'));
    await settle();
    expect(queue.status('q1')).toBe('unsaved');
    expect(queue.summary().offline).toBe(false);
    expect(events.rejected).toEqual([]);
    void queue.flush();
    await settle();
    expect(call(1).request.idempotencyKey).toBe('key-1');
  });

  it('keeps the answer and its key when a 2xx carries no usable version', async () => {
    const { queue, call } = harness();
    queue.setAnswer('q1', choice('A'));
    await settle();
    call(0).resolve({ version: 0 });
    await settle();
    expect(queue.version('q1')).toBeNull();
    expect(queue.status('q1')).toBe('unsaved');
    void queue.flush();
    await settle();
    expect(call(1).request).toEqual(call(0).request);
  });
});

describe('EXAM_IDEMPOTENCY_KEY_REUSED', () => {
  it('is retried once with a fresh key and the same body', async () => {
    const { queue, calls, call, events } = harness();
    queue.setAnswer('q1', choice('A'));
    await settle();
    call(0).reject(apiError(409, 'EXAM_IDEMPOTENCY_KEY_REUSED'));
    await settle();
    expect(calls).toHaveLength(2);
    expect(call(1).request).toEqual({
      answer: { choice: 'A' },
      isFlagged: false,
      expectedVersion: null,
      idempotencyKey: 'key-2',
    });
    call(1).resolve({ version: 1 });
    await settle();
    expect(queue.status('q1')).toBe('saved');
    expect(events.rejected).toEqual([]);
  });

  it('fails only that question the second time', async () => {
    const { queue, calls, call, events } = harness();
    queue.setAnswer('q1', choice('A'));
    queue.setAnswer('q2', choice('B'));
    await settle();
    call(0).reject(apiError(409, 'EXAM_IDEMPOTENCY_KEY_REUSED'));
    await settle();
    call(2).reject(apiError(409, 'EXAM_IDEMPOTENCY_KEY_REUSED'));
    await settle();
    expect(calls).toHaveLength(3);
    expect(events.rejected).toEqual([['q1', { status: 409, code: 'EXAM_IDEMPOTENCY_KEY_REUSED' }]]);
    expect(queue.status('q1')).toBe('unsaved');
    expect(events.halts).toEqual([]);
    call(1).resolve({ version: 1 });
    await settle();
    expect(queue.status('q2')).toBe('saved');
  });
});

describe('EXAM_ANSWER_VERSION_CONFLICT', () => {
  const current = { answer: { choice: 'Z' }, isFlagged: true, version: 7 };

  it('adopts details.current and drops the rejected answer', async () => {
    const { queue, calls, call, events } = harness();
    queue.setAnswer('q1', choice('A'));
    await settle();
    call(0).reject(apiError(409, 'EXAM_ANSWER_VERSION_CONFLICT', { current }));
    await settle();
    expect(calls).toHaveLength(1);
    expect(events.conflicts).toEqual([['q1', { answer: { choice: 'Z' }, isFlagged: true, version: 7 }]]);
    expect(queue.version('q1')).toBe(7);
    expect(queue.status('q1')).toBe('saved');
    expect(queue.summary().pending).toBe(0);
    queue.setAnswer('q1', choice('B'));
    await settle();
    expect(call(1).request.expectedVersion).toBe(7);
  });

  it('sends a newer edit with the adopted version and raises no conflict', async () => {
    const { queue, call, events } = harness();
    queue.setAnswer('q1', choice('A'));
    await settle();
    queue.setAnswer('q1', choice('B'));
    call(0).reject(apiError(409, 'EXAM_ANSWER_VERSION_CONFLICT', { current }));
    await settle();
    expect(call(1).request).toEqual({
      answer: { choice: 'B' },
      isFlagged: false,
      expectedVersion: 7,
      idempotencyKey: 'key-2',
    });
    expect(events.conflicts).toEqual([]);
  });

  it('goes back to null when the server has no row', async () => {
    const { queue, call, events } = harness({
      initialRows: [{ questionKey: 'q1', answer: { choice: 'A' }, isFlagged: false, version: 3 }],
    });
    queue.setAnswer('q1', choice('B'));
    await settle();
    call(0).reject(apiError(409, 'EXAM_ANSWER_VERSION_CONFLICT', { current: null }));
    await settle();
    expect(events.conflicts).toEqual([['q1', null]]);
    expect(queue.version('q1')).toBeNull();
    expect(queue.status('q1')).toBe('idle');
  });

  it('rejects the answer when the reply carries no current row', async () => {
    const { queue, calls, call, events } = harness();
    queue.setAnswer('q1', choice('A'));
    await settle();
    call(0).reject(apiError(409, 'EXAM_ANSWER_VERSION_CONFLICT'));
    await settle();
    expect(calls).toHaveLength(1);
    expect(events.rejected).toEqual([['q1', { status: 409, code: 'EXAM_ANSWER_VERSION_CONFLICT' }]]);
    expect(queue.status('q1')).toBe('unsaved');
  });
});

describe('closed attempt', () => {
  it.each([
    ['EXAM_ATTEMPT_EXPIRED', 'expired'],
    ['EXAM_ATTEMPT_CLOSED', 'closed'],
  ] as const)('%s halts the queue and reports the unsent questions', async (code, reason) => {
    const { queue, calls, call, events } = harness();
    queue.setAnswer('q1', choice('A'));
    await settle();
    call(0).resolve({ version: 1 });
    queue.setAnswer('q2', choice('B'));
    queue.setAnswer('q3', choice('C'));
    await settle();
    queue.setAnswer('q3', choice('D'));
    call(1).reject(apiError(409, code));
    await settle();
    expect(events.halts).toEqual([[reason, ['q2', 'q3']]]);
    expect(queue.summary()).toEqual({
      status: 'unsaved',
      pending: 0,
      offline: false,
      halted: reason,
      unsentKeys: ['q2', 'q3'],
    });
    expect(queue.status('q1')).toBe('saved');
    expect(queue.status('q2')).toBe('unsaved');
    // The request of q3 that was already in flight comes back late: nothing more is sent.
    call(2).resolve({ version: 1 });
    queue.setAnswer('q4', choice('E'));
    await queue.flush();
    await settle();
    expect(calls).toHaveLength(3);
    expect(events.halts).toHaveLength(1);
  });
});

describe('other answers of the server', () => {
  it('a 400 fails that answer only and still sends the newer edit', async () => {
    const { queue, call, events } = harness();
    queue.setAnswer('q1', choice('A'));
    await settle();
    queue.setAnswer('q1', choice('B'));
    call(0).reject(apiError(400, 'EXAM_ANSWER_INVALID', { field: 'answer.choice' }));
    await settle();
    expect(events.rejected).toEqual([['q1', { status: 400, code: 'EXAM_ANSWER_INVALID' }]]);
    expect(call(1).request.answer).toEqual({ choice: 'B' });
    call(1).resolve({ version: 1 });
    await settle();
    expect(queue.status('q1')).toBe('saved');
  });

  it('passes remainingSeconds of a save to the timer', async () => {
    const { queue, call, events } = harness();
    queue.setAnswer('q1', choice('A'));
    await settle();
    call(0).resolve({ version: 1, remainingSeconds: 1234 });
    await settle();
    expect(events.remaining).toEqual([1234]);
  });
});

describe('state for the UI', () => {
  it('goes idle, saving, saved', async () => {
    const { queue, call } = harness();
    expect(queue.status('q1')).toBe('idle');
    queue.setAnswer('q1', choice('A'));
    await settle();
    expect(queue.status('q1')).toBe('saving');
    expect(queue.summary()).toEqual({
      status: 'saving',
      pending: 1,
      offline: false,
      halted: null,
      unsentKeys: [],
    });
    call(0).resolve({ version: 1 });
    await settle();
    expect(queue.status('q1')).toBe('saved');
    expect(queue.summary().status).toBe('saved');
  });

  it('tells the UI when something changed', async () => {
    const { queue, call, events } = harness();
    queue.setAnswer('q1', choice('A'));
    await settle();
    const afterSend = events.changes;
    expect(afterSend).toBeGreaterThan(0);
    call(0).resolve({ version: 1 });
    await settle();
    expect(events.changes).toBeGreaterThan(afterSend);
  });

  it('is silent after dispose', async () => {
    const { queue, calls, call, events } = harness();
    queue.setAnswer('q1', choice('A'));
    await settle();
    queue.dispose();
    const seen = events.changes;
    call(0).resolve({ version: 1, remainingSeconds: 10 });
    queue.setAnswer('q1', choice('B'));
    await settle();
    expect(events.changes).toBe(seen);
    expect(events.remaining).toEqual([]);
    expect(calls).toHaveLength(1);
  });
});

describe('flush', () => {
  it('resolves at once when nothing is pending', async () => {
    const { queue, calls } = harness();
    await queue.flush();
    expect(calls).toHaveLength(0);
  });

  it('resolves only after the newest value has been saved', async () => {
    const { queue, call } = harness();
    queue.setAnswer('q1', choice('A'));
    await settle();
    queue.setAnswer('q1', choice('B'));
    let done = false;
    const flushed = queue.flush().then(() => {
      done = true;
    });
    call(0).resolve({ version: 1 });
    await settle();
    expect(done).toBe(false);
    call(1).resolve({ version: 2 });
    await flushed;
    expect(queue.summary().pending).toBe(0);
  });

  it('resolves when the queue halts', async () => {
    const { queue, call } = harness();
    queue.setAnswer('q1', choice('A'));
    await settle();
    const flushed = queue.flush();
    call(0).reject(apiError(409, 'EXAM_ATTEMPT_EXPIRED'));
    await flushed;
    expect(queue.summary().halted).toBe('expired');
  });

  it('resolves with the answer still queued when the network is down', async () => {
    const { queue, call } = harness();
    queue.setAnswer('q1', choice('A'));
    await settle();
    const flushed = queue.flush();
    call(0).reject(networkError());
    await flushed;
    expect(queue.summary().pending).toBe(1);
  });
});

describe('classifySaveError', () => {
  it('reads the session errors and errors that carry details', () => {
    expect(classifySaveError(new NetworkError())).toEqual({ kind: 'network' });
    expect(classifySaveError(new ApiError(409, 'EXAM_ATTEMPT_CLOSED'))).toEqual({
      kind: 'api',
      status: 409,
      code: 'EXAM_ATTEMPT_CLOSED',
      details: undefined,
    });
    expect(classifySaveError(apiError(409, 'X', { current: null }))).toEqual({
      kind: 'api',
      status: 409,
      code: 'X',
      details: { current: null },
    });
    expect(classifySaveError(new Error('parse'))).toEqual({ kind: 'unknown' });
    expect(classifySaveError('boom')).toEqual({ kind: 'unknown' });
  });
});
