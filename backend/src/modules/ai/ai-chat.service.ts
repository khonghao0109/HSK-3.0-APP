import { createHash } from 'node:crypto';

import {
  HttpException,
  Inject,
  Injectable,
  Logger,
  ValidationPipe,
} from '@nestjs/common';
import {
  type AiConversationKind,
  type AiTurn,
  ExamAttemptStatus,
  Prisma,
} from '@prisma/client';
import { isUUID } from 'class-validator';

import { createSafeValidationException } from '../../common/validation/safe-validation-exception.factory';
import { PrismaService } from '../../prisma/prisma.service';
import { EXAM_SAVE_GRACE_SECONDS } from '../exam/exam.service';
import {
  DEFAULT_USER_PROFILE,
  validateTimezone,
} from '../user/validation/user-profile.validator';
import { AiAccessService } from './ai-access.service';
import { AI_CHAT_CONFIG, type AiChatConfig } from './ai-chat-config';
import { loadExamQuestion, loadExerciseQuestion } from './ai-chat-context';
import { reserveDailyTurn } from './ai-chat-data';
import type { AiChatSink } from './ai-chat.sink';
import {
  type AiCitation,
  resolveCitations,
  storedCitations,
  toCitations,
} from './ai-citations';
import { loadCoachSummary } from './ai-coach-summary';
import {
  aiBlockedDuringExam,
  aiChatNotAvailable,
  aiContextNotAllowed,
  aiConversationNotFound,
  aiDailyQuotaExceeded,
  aiDisabled,
  aiEventReused,
  aiProviderBusy,
  aiRateLimited,
  aiTurnInProgress,
  aiTutorDisabled,
  AI_ERROR_CODES,
} from './ai-errors';
import { loadExtraSources } from './ai-extra-sources';
import { resolveLearnerLevel } from './ai-learner-level';
import { aiQuotaDay, providerQuotaDay } from './ai-quota-day';
import { AiRagClient, type ProviderErrorCode } from './ai-rag.client';
import {
  buildRagRequest,
  fitRagQuestion,
  type RagHistoryItem,
  type RagMode,
  type RagQuestion,
} from './ai-rag-payload';
import {
  addProviderAttempts,
  type AiCounter,
  aiCounterKeys,
  lockAccess,
  refundStaleTurns,
  refundTurn,
  takeCounter,
} from './ai-turn-ledger';
import { AiChatRequestDto } from './dto/ai-chat.dto';

/** chat-spec §4: turns that were not refunded, in any 24 hours. */
export const AI_ROLLING_TURN_LIMIT = 20;
const DAY_MS = 86_400_000;
/** chat-spec §4: messages of the conversation sent along. */
const HISTORY_MESSAGES = 6;

/**
 * The answer stored and shown when the provider's safety layer blocks a turn
 * before it said anything (chat-spec §2.1 rule 4): the turn is charged, so the
 * learner must see why.
 */
export const AI_BLOCKED_ANSWER =
  'Mình không thể trả lời nội dung này. Mình có thể giúp bạn học tiếng Trung: từ vựng, ngữ pháp, bài học và luyện hội thoại.';

/**
 * The answer stored and shown when the provider finished a turn without any
 * text: the provider answered, so the turn is charged (chat-spec §4).
 */
export const AI_EMPTY_ANSWER =
  'Mình chưa có câu trả lời cho câu này. Bạn thử hỏi lại theo cách khác nhé.';

/** The reason written when the gateway switches the chat off by itself. */
const MISCONFIGURED_REASON = 'provider_misconfigured';

/**
 * chat-spec §4: what makes two sends "the same request". The id itself is the
 * key of the turn, so it is not part of the hash.
 */
export function aiChatRequestHash(
  dto: Pick<AiChatRequestDto, 'conversationId' | 'message' | 'context'>,
): string {
  const { context } = dto;
  const canonical = [
    dto.conversationId ?? null,
    dto.message,
    context === undefined || context === null
      ? null
      : [
          context.type,
          'attemptId' in context ? context.attemptId : null,
          'questionKey' in context ? context.questionKey : null,
          'scenario' in context ? context.scenario : null,
        ],
  ];
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

// The global pipe of main.ts, run by hand: chat-spec §1.2 puts the replay and
// the kill switch (rows 4 and 5) before the body (row 6).
const bodyPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  transformOptions: { enableImplicitConversion: true },
  exceptionFactory: createSafeValidationException,
});

async function parseBody(
  raw: unknown,
): Promise<
  { dto: AiChatRequestDto; requestHash: string } | { invalid: HttpException }
> {
  try {
    const dto = (await bodyPipe.transform(raw, {
      type: 'body',
      metatype: AiChatRequestDto,
    })) as AiChatRequestDto;
    return { dto, requestHash: aiChatRequestHash(dto) };
  } catch (error) {
    if (error instanceof HttpException) return { invalid: error };
    throw error;
  }
}

/** Another request reserved the same turn first: look at the turn again. */
class LostTurnRace extends Error {}

type Plan = {
  conversationId: number | null;
  kind: AiConversationKind;
  /** What rag-api is asked to do: the kind, or `explain` for an "Hỏi AI" turn. */
  mode: RagMode;
  scenario?: string;
  /** Read by the backend from the row the context names (§6.1). */
  question?: RagQuestion;
};
type Reservation = {
  turnId: number;
  remaining: number;
  resetsAt: Date;
  projectCounters: AiCounter[];
};
type Answer = { conversationId: number; messageId: number };

/**
 * M7.4c3: `POST /ai/chat`. The flag, JWT and access (rows 1 to 3 of chat-spec
 * §1.2) are guards; this service is rows 4 to 8, in that order.
 */
@Injectable()
export class AiChatService {
  private readonly logger = new Logger(AiChatService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AiAccessService,
    private readonly rag: AiRagClient,
    @Inject(AI_CHAT_CONFIG) private readonly config: AiChatConfig,
  ) {}

  /**
   * Answers into `sink`. Everything that goes wrong before the answer starts
   * is thrown as an HttpException. `signal` fires when the learner goes away.
   */
  async chat(
    userId: number,
    raw: unknown,
    sink: AiChatSink,
    signal: AbortSignal,
  ): Promise<void> {
    // A turn whose process died must not look "in progress" for ever (§4).
    await refundStaleTurns(this.prisma, userId);
    const body = await parseBody(raw);
    const clientEventId = 'dto' in body ? body.dto.clientEventId : uuidOf(raw);
    // An invalid body never equals a stored request.
    const requestHash = 'dto' in body ? body.requestHash : null;

    for (let tries = 0; ; tries += 1) {
      // Row 4: the same clientEventId again.
      const turn =
        clientEventId === null
          ? null
          : await this.prisma.aiTurn.findUnique({
              where: { userId_clientEventId: { userId, clientEventId } },
            });
      if (turn !== null) {
        if (turn.requestHash !== requestHash) throw aiEventReused();
        if (turn.status === 'reserved') throw aiTurnInProgress();
        if (turn.status === 'answered') return this.replay(userId, turn, sink);
      }

      // Row 5: the kill switch in the database.
      const now = new Date();
      const runtime = await this.prisma.aiRuntimeState.findUnique({
        where: { id: 1 },
        select: { enabled: true, blockedUntil: true },
      });
      if (runtime?.enabled === false) throw aiDisabled();
      if (runtime?.blockedUntil && runtime.blockedUntil > now)
        throw aiProviderBusy({ retryAt: runtime.blockedUntil });

      // Row 6: the body and what it points at.
      if (!('dto' in body)) throw body.invalid;
      const { dto } = body;
      const plan = await this.plan(userId, dto, now);

      // Row 7: rate, project caps, then the quota. The rate is counted on
      // its own, before the transaction, so refused messages count too: a
      // learner over the quota cannot loop on the project-wide counter rows.
      if (
        tries === 0 &&
        !(await takeCounter(
          this.prisma,
          aiCounterKeys(now, userId).userMinute,
          this.config.userPerMinute,
        ))
      )
        throw aiRateLimited();
      // The backend's own settings are missing: nothing to reserve or count,
      // and no reason to switch the chat off in the database (chat-spec §5).
      if (
        this.config.ragUrl === undefined ||
        this.config.ragSecret === undefined
      ) {
        this.logger.error(
          'AI chat cannot reach rag-api: AI_RAG_URL or AI_RAG_SHARED_SECRET is not set (code=rag_not_configured)',
        );
        throw aiProviderBusy();
      }
      // Gone already (§4): nothing is reserved, counted or sent.
      if (signal.aborted) return;
      const reservation = await this.reserve(
        userId,
        dto.clientEventId,
        body.requestHash,
        turn?.id,
        now,
      );
      if (reservation === null) {
        if (tries > 0) throw aiTurnInProgress();
        continue;
      }

      // Row 8.
      return this.run(userId, dto, plan, reservation, sink, signal, now);
    }
  }

  /** The stored answer of a turn that was already answered. */
  private async replay(
    userId: number,
    turn: AiTurn,
    sink: AiChatSink,
  ): Promise<void> {
    const answer =
      turn.messageId === null
        ? null
        : await this.prisma.aiMessage.findUnique({
            where: { id: turn.messageId },
          });
    // Deleted by the learner, or never stored (they hung up before it started).
    if (answer === null) throw aiEventReused();
    // §3.1: what stopped being public since the answer is no source any more.
    const [citations] = await resolveCitations(this.prisma, [
      storedCitations(answer.citations),
    ]);

    const { day, resetsAt } = aiQuotaDay(
      new Date(),
      await this.timezoneOf(userId),
    );
    const usage = await this.prisma.aiUsageDay.findUnique({
      where: { userId_day: { userId, day: new Date(`${day}T00:00:00.000Z`) } },
      select: { used: true },
    });
    sink.meta({
      conversationId: answer.conversationId,
      messageId: answer.id,
      remaining: Math.max(0, this.config.dailyTurns - (usage?.used ?? 0)),
      resetsAt,
    });
    sink.delta(answer.text);
    if (answer.incomplete) {
      sink.error({ code: AI_ERROR_CODES.providerBusy, refunded: false });
      return;
    }
    sink.citations(citations);
    sink.done({
      // shortcut: the flag of the day of the answer, also when a source was
      // dropped since: the message does not store its mode. Upgrade if
      // learners see an answer without sources and without the label.
      outOfCurriculum: answer.outOfCurriculum,
      refused: answer.refused,
    });
  }

  /**
   * Row 6 after the body itself: ownership, open exam, context and kind, tutor
   * switch, then the row the context names. All before any reservation.
   */
  private async plan(
    userId: number,
    dto: AiChatRequestDto,
    now: Date,
  ): Promise<Plan> {
    const access = await this.access.findAccess(userId);
    // Revoked after the guard let the request in.
    if (access === null) throw aiChatNotAvailable();

    const conversation =
      dto.conversationId === undefined
        ? null
        : await this.prisma.aiConversation.findFirst({
            where: { id: dto.conversationId, userId },
            select: { id: true, kind: true, scenario: true },
          });
    if (dto.conversationId !== undefined && conversation === null)
      throw aiConversationNotFound();

    // An attempt past its deadline and the save grace (answers are accepted
    // until then) is over even before a request marks it so: the boundary of
    // `loadExamQuestion`.
    const openExam = await this.prisma.examAttempt.findFirst({
      where: {
        userId,
        status: ExamAttemptStatus.in_progress,
        expiresAt: {
          gt: new Date(now.getTime() - EXAM_SAVE_GRACE_SECONDS * 1000),
        },
      },
      select: { id: true },
    });
    if (openExam !== null) throw aiBlockedDuringExam();

    const { context } = dto;
    const type = context?.type;
    const explains = type === 'exam_question' || type === 'exercise_attempt';
    // §6.1: `coach_review` opens a coach conversation or continues one, and a
    // scenario only opens a roleplay; follow-up turns carry no context. A
    // question is never explained inside a roleplay or a coach conversation:
    // the spec gives those turns one mode each.
    if (
      conversation !== null &&
      (type === 'roleplay' ||
        (type === 'coach_review' && conversation.kind !== 'coach') ||
        (explains &&
          (conversation.kind === 'roleplay' || conversation.kind === 'coach')))
    )
      throw aiContextNotAllowed();
    const opened: AiConversationKind =
      type === 'coach_review'
        ? 'coach'
        : type === 'roleplay'
          ? 'roleplay'
          : 'assistant';
    const kind = conversation?.kind ?? opened;
    // Switched off: no summary is built and no turn of a coach conversation,
    // so none of its history, goes anywhere (§6.1).
    if (kind === 'coach' && !access.tutorEnabled) throw aiTutorDisabled();

    // The client sends ids only: the question is the caller's own finished
    // attempt, read here (404 or 422 otherwise).
    const question =
      context?.type === 'exam_question'
        ? await loadExamQuestion(this.prisma, userId, context, now)
        : context?.type === 'exercise_attempt'
          ? await loadExerciseQuestion(this.prisma, userId, context.attemptId)
          : undefined;
    // Too long to send whole: refused here, not sent without its content.
    if (question !== undefined && fitRagQuestion(question) === null)
      throw aiContextNotAllowed();

    // Q397: the opening turn brings the scenario, later turns use the stored one.
    const scenario =
      context?.type === 'roleplay' ? context.scenario : conversation?.scenario;
    return {
      conversationId: conversation?.id ?? null,
      kind,
      // shortcut: an explained question opens or continues an assistant
      // conversation (the spec names no kind for it) and is not stored, so
      // follow-up turns see it only through the history. Upgrade when the
      // spec says what an `explain` conversation is.
      mode: explains ? 'explain' : kind,
      ...(question === undefined ? {} : { question }),
      ...(typeof scenario === 'string' ? { scenario } : {}),
    };
  }

  /**
   * Row 7 after the rate, in one transaction: a refusal at any step rolls the
   * project counters back, so they count exactly the turns that go on to
   * rag-api. `null` when another request took the same clientEventId in the
   * meantime.
   */
  private async reserve(
    userId: number,
    clientEventId: string,
    requestHash: string,
    refundedTurnId: number | undefined,
    now: Date,
  ): Promise<Reservation | null> {
    const timezone = await this.timezoneOf(userId);
    const { day, resetsAt } = aiQuotaDay(now, timezone);
    const dayDate = new Date(`${day}T00:00:00.000Z`);
    const counters = aiCounterKeys(now, userId);
    const { projectPerMinuteCap, projectDailyCap, dailyTurns } = this.config;
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (!(await lockAccess(tx, userId))) throw aiChatNotAvailable();
        for (const [window, counter, cap] of [
          ['minute', counters.projectMinute, projectPerMinuteCap],
          ['day', counters.projectDay, projectDailyCap],
        ] as const)
          if (!(await takeCounter(tx, counter, cap))) {
            // No turn exists yet, so there is no turn id to print.
            this.logger.warn(
              `AI turn refused code=project_cap window=${window}`,
            );
            throw aiProviderBusy(
              cap === undefined ? {} : { retryAt: counter.expireAt },
            );
          }

        if (!(await reserveDailyTurn(tx, userId, day, dailyTurns)))
          throw aiDailyQuotaExceeded(resetsAt);
        // The profile timezone is the learner's to change (§4): whatever the
        // local day says, the last 24 hours hold at most twenty charged turns.
        const [twentieth] = await tx.aiTurn.findMany({
          where: {
            userId,
            status: { not: 'refunded' },
            reservedAt: { gt: new Date(now.getTime() - DAY_MS) },
          },
          orderBy: { reservedAt: 'desc' },
          skip: AI_ROLLING_TURN_LIMIT - 1,
          take: 1,
          select: { reservedAt: true },
        });
        if (twentieth !== undefined)
          throw aiDailyQuotaExceeded(
            new Date(twentieth.reservedAt.getTime() + DAY_MS),
          );

        let turnId = refundedTurnId;
        if (turnId === undefined) {
          const created = await tx.aiTurn.create({
            data: { userId, clientEventId, requestHash, day: dayDate },
            select: { id: true },
          });
          turnId = created.id;
        } else {
          const { count } = await tx.aiTurn.updateMany({
            where: { id: turnId, status: 'refunded' },
            data: {
              status: 'reserved',
              day: dayDate,
              reservedAt: now,
              ragCalledAt: null,
            },
          });
          if (count !== 1) throw new LostTurnRace();
        }
        const usage = await tx.aiUsageDay.findUniqueOrThrow({
          where: { userId_day: { userId, day: dayDate } },
          select: { used: true },
        });
        return {
          turnId,
          remaining: Math.max(0, dailyTurns - usage.used),
          resetsAt,
          projectCounters: [counters.projectMinute, counters.projectDay],
        };
      });
    } catch (error) {
      // unique (userId, clientEventId): a twin of this request got there first.
      const twin =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002';
      if (twin || error instanceof LostTurnRace) return null;
      throw error;
    }
  }

  /** Row 8: call rag-api and settle the turn (chat-spec §4, §5). */
  private async run(
    userId: number,
    dto: AiChatRequestDto,
    plan: Plan,
    reservation: Reservation,
    sink: AiChatSink,
    signal: AbortSignal,
    now: Date,
  ): Promise<void> {
    const started = Date.now();
    const { turnId } = reservation;
    // Until rag-api is called nothing was sent: whatever fails hands the turn
    // back at once (exactly once), so the learner is not charged, and a resend
    // of the same clientEventId is not "in progress" for two minutes (§4).
    const unsent = async <T>(work: () => Promise<T>): Promise<T> => {
      try {
        return await work();
      } catch (error) {
        await refundTurn(this.prisma, turnId);
        throw error;
      }
    };
    const payload = await unsent(async () => {
      const level = await resolveLearnerLevel(this.prisma, userId);
      return buildRagRequest({
        mode: plan.mode,
        level,
        message: dto.message,
        history: await this.historyOf(plan.conversationId),
        question: plan.question,
        // §7: built for a coach turn only; `plan` refused it with the tutor
        // off. The instant of the whole turn, like the checks before it.
        summary:
          plan.mode === 'coach'
            ? await loadCoachSummary(this.prisma, userId, now, level)
            : undefined,
        scenario: plan.scenario,
        // §3.1: words the message itself names, never one from the history.
        extraSources:
          plan.mode === 'assistant' || plan.mode === 'explain'
            ? await loadExtraSources(this.prisma, dto.message)
            : undefined,
      });
    });
    const log = (outcome: string, code?: ProviderErrorCode, attempts = 1) =>
      this.logger.log(
        `AI turn ${payload.turnId} outcome=${outcome}${code ? ` code=${code}` : ''} attempts=${String(attempts)} ms=${String(Date.now() - started)}`,
      );

    let text = '';
    let answer: Answer | null = null;
    /** Stores the question and the answer so far, then opens the response. */
    const begin = async (): Promise<Answer> => {
      const stored = await this.storeBeginning(userId, turnId, plan, {
        question: dto.message,
        text,
      });
      sink.meta({
        ...stored,
        remaining: reservation.remaining,
        resetsAt: reservation.resetsAt,
      });
      sink.delta(text);
      return stored;
    };

    // chat-spec §4: only a learner who goes away after rag-api was called is
    // charged. Gone before that: nothing was sent, the turn is handed back.
    if (signal.aborted) {
      await refundTurn(this.prisma, turnId);
      log('gone', undefined, 0);
      return;
    }

    // Marked before the call, so even a process that dies right after it
    // leaves a turn the sweep of stale reservations charges (§4). Outside the
    // `try`: when this fails nothing was sent and the turn is refunded.
    await unsent(() =>
      this.prisma.aiTurn.update({
        where: { id: turnId },
        data: { ragCalledAt: new Date() },
      }),
    );

    // From here on rag-api has the request: no path may leave the turn
    // `reserved`.
    try {
      for await (const event of this.rag.chat(payload, signal)) {
        if (event.type === 'delta') {
          text += event.text;
          if (answer !== null) sink.delta(event.text);
          else if (text.trim() !== '') answer = await begin();
          continue;
        }
        await addProviderAttempts(
          this.prisma,
          reservation.projectCounters,
          event.attempts - 1,
        );

        const blocked = event.type === 'error' && event.code === 'blocked';
        if (answer === null && (blocked || event.type === 'result')) {
          // Charged, so the learner must see an answer: a fixed sentence when
          // the provider blocked the turn or finished it without any text.
          text = blocked ? AI_BLOCKED_ANSWER : AI_EMPTY_ANSWER;
          answer = await begin();
        }
        if (answer !== null && (event.type === 'result' || blocked)) {
          // `blocked` is a refused answer and is charged (§5).
          const refused = event.type === 'error' || event.refused;
          // §3.1: only sources a learner can open now, each with its label.
          const [citations] = await resolveCitations(this.prisma, [
            event.type === 'result' ? toCitations(event.sourceKeys) : [],
          ]);
          // After the filter: sources that are all gone are no source.
          const outOfCurriculum =
            plan.mode === 'assistant' && !refused && citations.length === 0;
          // §6.2: only actions the backend itself suggested, never an id or a
          // link made up by the model.
          const chosen = event.type === 'result' ? event.actionIds : [];
          const nextActions = (payload.summary?.suggestedActions ?? [])
            .filter(({ id }) => chosen.includes(id))
            .map(({ label, target }) => ({ label, target }));
          await this.settle(turnId, answer.messageId, {
            text,
            // Ids only: the label is read again whenever the answer is shown.
            citations: storedCitations(citations),
            refused,
            outOfCurriculum,
            incomplete: false,
          });
          sink.citations(citations);
          sink.done({
            outOfCurriculum,
            refused,
            ...(nextActions.length === 0 ? {} : { nextActions }),
          });
          log(
            refused ? 'refused' : 'answered',
            event.type === 'error' ? event.code : undefined,
            event.attempts,
          );
          return;
        }

        // An operational provider error.
        const code = event.type === 'error' ? event.code : 'unavailable';
        const retryAt =
          code === 'quota_exhausted'
            ? providerQuotaDay(new Date()).resetsAt
            : undefined;
        if (retryAt !== undefined)
          await this.prisma.aiRuntimeState.upsert({
            where: { id: 1 },
            create: { blockedUntil: retryAt },
            update: { blockedUntil: retryAt },
          });
        if (code === 'misconfigured') {
          const off = {
            enabled: false,
            reason: MISCONFIGURED_REASON,
            updatedById: null,
          };
          await this.prisma.aiRuntimeState.upsert({
            where: { id: 1 },
            create: off,
            update: off,
          });
          this.logger.error(
            `AI chat switched off: provider misconfigured (turn ${payload.turnId})`,
          );
        }
        const retryAfterSeconds =
          event.type === 'error' && event.retryAfterMs !== undefined
            ? Math.ceil(event.retryAfterMs / 1000)
            : undefined;

        if (answer !== null) {
          // Text already went out: the turn is charged, the partial answer kept.
          await this.settle(turnId, answer.messageId, {
            text,
            incomplete: true,
          });
          sink.error({
            code:
              code === 'misconfigured'
                ? AI_ERROR_CODES.disabled
                : AI_ERROR_CODES.providerBusy,
            ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
            ...(retryAt === undefined ? {} : { retryAt }),
            refunded: false,
          });
          log('incomplete', code, event.attempts);
          return;
        }
        await refundTurn(this.prisma, turnId);
        log('refunded', code, event.attempts);
        if (code === 'misconfigured') throw aiDisabled();
        throw aiProviderBusy({
          ...(retryAt === undefined ? {} : { retryAt }),
          ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
        });
      }

      // No final event: the learner went away after rag-api was called. The
      // provider has the request, so the turn stays charged (§4).
      if (answer === null) {
        await this.prisma.aiTurn.updateMany({
          where: { id: turnId, status: 'reserved' },
          data: { status: 'answered' },
        });
      } else {
        await this.settle(turnId, answer.messageId, { text, incomplete: true });
      }
      log('cancelled');
    } catch (error) {
      await this.prisma.aiTurn.updateMany({
        where: { id: turnId, status: 'reserved' },
        data: { status: 'answered' },
      });
      if (answer === null) {
        // The conversation was deleted while rag-api was answering.
        const conversationGone =
          plan.conversationId !== null &&
          error instanceof Prisma.PrismaClientKnownRequestError &&
          (error.code === 'P2003' || error.code === 'P2025');
        throw conversationGone ? aiConversationNotFound() : error;
      }
      // Best effort: a replay must not be shorter than what the learner saw.
      // An answer that was settled as complete stays as it is.
      await this.prisma.aiMessage
        .updateMany({
          where: { id: answer.messageId, incomplete: true },
          data: { text },
        })
        .catch(() => undefined);
      // The response is open already: end it as an answer that broke off.
      this.logger.error(
        `AI turn ${payload.turnId} failed after its answer started (${error instanceof Error ? error.name : 'unknown error'})`,
      );
      sink.error({ code: AI_ERROR_CODES.providerBusy, refunded: false });
    }
  }

  /** The conversation (when new), the question and the first text of the answer. */
  private storeBeginning(
    userId: number,
    turnId: number,
    plan: Plan,
    first: { question: string; text: string },
  ): Promise<Answer> {
    return this.prisma.$transaction(async (tx) => {
      const conversationId =
        plan.conversationId ??
        (
          await tx.aiConversation.create({
            // As typed (Q397); masking happens on the way out only.
            data: { userId, kind: plan.kind, scenario: plan.scenario },
            select: { id: true },
          })
        ).id;
      await tx.aiMessage.create({
        data: { conversationId, role: 'user', text: first.question },
      });
      // `incomplete` until the answer is settled.
      const answer = await tx.aiMessage.create({
        data: {
          conversationId,
          role: 'model',
          text: first.text,
          incomplete: true,
        },
        select: { id: true },
      });
      await tx.aiTurn.update({
        where: { id: turnId },
        data: { messageId: answer.id },
      });
      return { conversationId, messageId: answer.id };
    });
  }

  /**
   * The final state of an answer; the turn is charged from here on. The
   * learner may have deleted the conversation meanwhile: then there is no
   * message left to update, and the turn is charged all the same.
   */
  private async settle(
    turnId: number,
    messageId: number,
    answer: {
      text: string;
      incomplete: boolean;
      citations?: AiCitation[];
      refused?: boolean;
      outOfCurriculum?: boolean;
    },
  ): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.aiMessage.updateMany({
        where: { id: messageId },
        data: answer,
      }),
      this.prisma.aiTurn.updateMany({
        where: { id: turnId, status: 'reserved' },
        data: { status: 'answered' },
      }),
    ]);
  }

  private async timezoneOf(userId: number): Promise<string> {
    const profile = await this.prisma.userProfile.findUnique({
      where: { userId },
      select: { timezone: true },
    });
    const zone = validateTimezone(profile?.timezone);
    return zone.valid ? zone.normalized : DEFAULT_USER_PROFILE.timezone;
  }

  private async historyOf(
    conversationId: number | null,
  ): Promise<RagHistoryItem[]> {
    if (conversationId === null) return [];
    const latest = await this.prisma.aiMessage.findMany({
      where: { conversationId },
      orderBy: { id: 'desc' },
      take: HISTORY_MESSAGES,
      select: { role: true, text: true },
    });
    return latest.reverse();
  }
}

function uuidOf(raw: unknown): string | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { clientEventId } = raw as { clientEventId?: unknown };
  return isUUID(clientEventId) ? (clientEventId as string) : null;
}
