// "Hỏi AI" (Q388, Q408): ids only in the URL (chat-spec §6.1); the way back is
// derived from them, never sent, so it cannot point anywhere else.
export type AiAskContext =
  | { type: 'exam_question'; attemptId: number; questionKey: string }
  | { type: 'exercise_attempt'; attemptId: number };
/** Every context of `POST /ai/chat`; roleplay and coach go with the opening turn only (B3). */
export type AiChatContext =
  | AiAskContext
  | { type: 'roleplay'; scenario: string }
  | { type: 'coach_review' };
export type AiAsk = {
  kind: 'exam' | 'exercise';
  n: number;
  context: AiAskContext;
  back: string;
};

const DIGITS = /^[1-9]\d{0,9}$/u;
const KEY = /^q[1-9]\d{0,8}$/u;
// Ids are int4 columns, as the BFF and the backend check them.
const ID = {
  test: (v: string) => DIGITS.test(v) && Number(v) <= 2_147_483_647,
};
const NAMES = [
  'attemptId',
  'questionKey',
  'n',
  'exerciseAttemptId',
  'lessonId',
];
// G5 (TL, like Q420): pages an exercise ask may return to, matched whole.
// Anything else is dropped for the lesson page, so no free URL gets in.
const BACKS: ReadonlySet<string> = new Set(['/learn/review/mistakes']);

export const askExamHref = (
  attemptId: number,
  questionKey: string,
  n: number,
) =>
  `/learn/assistant/new?${new URLSearchParams({ attemptId: String(attemptId), questionKey, n: String(n) })}`;

export const askExerciseHref = (
  attemptId: number,
  n: number,
  lessonId: number,
  back?: string,
) =>
  `/learn/assistant/new?${new URLSearchParams({ exerciseAttemptId: String(attemptId), n: String(n), lessonId: String(lessonId), ...(back === undefined ? {} : { back }) })}`;

type Query = Record<string, string | string[] | undefined>;

/** `undefined`: no ask in the query; `null`: an ask that is wrong (404). */
export function parseAsk(query: Query): AiAsk | null | undefined {
  const [a, k, n, e, l] = NAMES.map((name) => {
    const value = query[name];
    return value === undefined || typeof value === 'string' ? value : '';
  });
  if ([a, k, n, e, l].every((value) => value === undefined)) return undefined;
  if (!ID.test(n ?? '')) return null;
  if (e !== undefined)
    return a === undefined && k === undefined && ID.test(e) && ID.test(l ?? '')
      ? {
          kind: 'exercise',
          n: Number(n),
          context: { type: 'exercise_attempt', attemptId: Number(e) },
          back:
            typeof query.back === 'string' && BACKS.has(query.back)
              ? query.back
              : `/learn/lessons/${l}/practice`,
        }
      : null;
  return l === undefined && ID.test(a ?? '') && KEY.test(k ?? '')
    ? {
        kind: 'exam',
        n: Number(n),
        context: {
          type: 'exam_question',
          attemptId: Number(a),
          questionKey: k ?? '',
        },
        back: `/learn/exam/attempts/${a}/review?q=${n}#q-${n}`,
      }
    : null;
}
