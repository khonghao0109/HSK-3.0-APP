import {
  BadRequestException,
  Body,
  Controller,
  Inject,
  Logger,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';

import { APP_CONFIG, type AppConfig, embeddingModelName } from '../config/env';
import { errorCode } from '../database/migrate';
import { PG_POOL } from '../database/pg-pool';
import {
  CHAT_PROVIDER,
  type ChatProvider,
  ProviderError,
  type ProviderErrorCode,
} from '../provider/chat-provider';
import { DEFAULT_TOP_K, MAX_QUERY_CHARS } from '../retrieval/retrieve-request';
import { type Queryable, retrieve } from '../retrieval/retrieval';
import { errorClass } from '../retrieval/retrieval.controller';
import {
  answerBlockFacts,
  AnswerSplitter,
  parseAnswerBlock,
} from './answer-block';
import {
  type ChatRequest,
  type ChatSource,
  parseChatBody,
} from './chat-request';
import { buildPrompt, citesSources, PROMPT_VERSION } from './prompt';

/** chat-spec §6.2 `RagEvent`: deltas, then exactly one `result` or `error`. */
type ChatEvent =
  | { type: 'delta'; text: string }
  | {
      type: 'result';
      sourceKeys: string[];
      refused: boolean;
      actionIds: string[];
      attempts: number;
      usage: { inputTokens: number; outputTokens: number };
    }
  | {
      type: 'error';
      code: ProviderErrorCode;
      attempts: number;
      retryAfterMs?: number;
    };

/**
 * `POST /internal/v1/chat`, behind the shared secret and the identity
 * backstop (src/security). Nothing of the turn's content is logged.
 */
@Controller('internal/v1')
export class ChatController {
  private readonly logger = new Logger(ChatController.name);

  constructor(
    @Inject(PG_POOL) private readonly db: Queryable,
    @Inject(CHAT_PROVIDER) private readonly provider: ChatProvider,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('chat')
  async chat(@Body() body: unknown, @Res() response: Response): Promise<void> {
    const request = parseChatBody(body);
    if (!request)
      throw new BadRequestException({
        error: { code: 'REQUEST_VALIDATION_FAILED' },
      });
    // Stops the provider call when the caller hangs up.
    const abort = new AbortController();
    response.on('close', () => abort.abort());
    // From here on every failure is an event: the backend reads a status
    // other than 200 as `unavailable` and loses the provider's code.
    response.status(200).set({
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store',
    });
    response.flushHeaders();

    const stats = { history: 0, sources: 0, answerChars: 0 };
    let last: Exclude<ChatEvent, { type: 'delta' }> | undefined;
    let blockFacts = '';
    const send = (event: ChatEvent) => {
      if (abort.signal.aborted) return;
      response.write(`data: ${JSON.stringify(event)}\n\n`);
      if (event.type === 'delta') stats.answerChars += event.text.length;
      else last = event;
    };
    try {
      const sources = await this.sourcesOf(request, abort.signal);
      const { input, sourceKeys } = buildPrompt(
        request,
        sources,
        await this.vocabularyOf(request),
      );
      stats.history = input.turns.length - 1;
      stats.sources = sourceKeys.length;
      const answer = new AnswerSplitter();
      let usage: { inputTokens: number; outputTokens: number } | undefined;
      let attempts = 1;
      for await (const chunk of this.provider.chat(input, abort.signal)) {
        if (chunk.type === 'usage') {
          ({ attempts, ...usage } = chunk);
          continue;
        }
        const text = answer.push(chunk.text);
        if (text !== '') send({ type: 'delta', text });
      }
      // A provider always ends with its usage (chat-provider.ts).
      if (!usage) throw new Error('The provider sent no usage');
      const text = answer.end();
      if (text !== '') send({ type: 'delta', text });
      const offered = {
        sources: sourceKeys,
        actions: request.summary?.suggestedActions.map(({ id }) => id) ?? [],
      };
      const facts = answerBlockFacts(answer.block, offered);
      blockFacts = ` block=${facts.block} droppedSources=${facts.droppedSources} droppedActions=${facts.droppedActions}`;
      send({
        type: 'result',
        ...parseAnswerBlock(answer.block, offered),
        attempts,
        usage: {
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
        },
      });
    } catch (error) {
      if (error instanceof ProviderError) {
        const { code, attempts, retryAfterMs } = error;
        send({
          type: 'error',
          code,
          attempts,
          // A whole number: the backend's parseRagEvent drops a fraction.
          ...(retryAfterMs === undefined
            ? {}
            : { retryAfterMs: Math.max(0, Math.ceil(retryAfterMs)) }),
        });
      } else if (!abort.signal.aborted) {
        // The code and the class only, as in retrieval.controller.ts: a
        // database error can quote the connection string.
        this.logger.error(
          `Chat failed (${errorCode(error)}, ${errorClass(error)})`,
        );
        // One attempt: what the backend already counted for this call.
        send({ type: 'error', code: 'unavailable', attempts: 1 });
      }
    }
    const outcome =
      last === undefined
        ? 'outcome=aborted'
        : last.type === 'result'
          ? `outcome=result attempts=${last.attempts} inputTokens=${last.usage.inputTokens} outputTokens=${last.usage.outputTokens}${blockFacts}`
          : `outcome=${last.code} attempts=${last.attempts}`;
    // Sizes and counts only (chat-spec §8: no chat content in logs).
    this.logger.log(
      `Chat turn turnId=${request.turnId} mode=${request.mode} prompt=${PROMPT_VERSION} level=${request.level} history=${stats.history}/${request.history.length} sources=${stats.sources} messageChars=${request.message.length} answerChars=${stats.answerChars} ${outcome}`,
    );
    response.end();
  }

  /**
   * The words a roleplay may use, as `喜欢 xǐhuan` (chat-spec §2.2): with the
   * level code alone the model used words of HSK2 to HSK4 (M7.4c6).
   * shortcut: HSK1 only, where the list is short and complete; upgrade when the
   * export holds every word of HSK2 (a partial list would forbid real words).
   */
  private async vocabularyOf(request: ChatRequest): Promise<string[]> {
    if (request.mode !== 'roleplay' || request.level !== 'HSK1') return [];
    const { rows } = await this.db.query<{ title: string }>(
      `SELECT title FROM rag_document
       WHERE source_type = 'word' AND level = $1 AND chunk_index = 0
       ORDER BY source_key`,
      [request.level],
    );
    return rows.map(({ title }) => title);
  }

  /**
   * The sources the model may cite, best first: the backend's exact
   * dictionary matches, then what retrieval finds (chat-spec §3.1), each key
   * once. Roleplay and coach get none and ask nothing (chat-spec §2).
   */
  private async sourcesOf(
    request: ChatRequest,
    signal: AbortSignal,
  ): Promise<ChatSource[]> {
    if (!citesSources(request.mode)) return [];
    const found = await retrieve(
      this.db,
      this.provider,
      {
        // Well formed for the embedding call: a lone surrogate becomes
        // U+FFFD, and the cut never keeps half of a pair.
        query: (request.question
          ? `${request.message}\n${request.question.content}`
          : request.message
        )
          .replace(/\p{Cs}/gu, '\ufffd')
          .slice(0, MAX_QUERY_CHARS)
          .replace(/[\ud800-\udbff]$/, ''),
        // Q401: all published content, whatever the learner's level; the
        // level only steers the wording, through the prompt.
        levels: null,
        types: null,
        topK: DEFAULT_TOP_K,
      },
      {
        embeddingModel: embeddingModelName(this.config),
        minScore: this.config.retrievalMinScore,
      },
      signal,
    );
    const all = [
      ...request.extraSources,
      ...found.map(({ sourceKey, title, content }) => ({
        key: sourceKey,
        title,
        text: content,
      })),
    ];
    return all.filter(
      (source, at) => all.findIndex(({ key }) => key === source.key) === at,
    );
  }
}
