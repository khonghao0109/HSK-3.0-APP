import type { Request, Response } from 'express';

import { toSuccessEnvelope } from '../../common/interceptors/transform.interceptor';
import { resolveRequestId } from '../../common/middleware/request-id.middleware';
import type { AiLabelledCitation } from './ai-citations';
import type { AiChatAnswerDto } from './dto/ai-chat.dto';

export type AiChatMeta = {
  conversationId: number;
  messageId: number;
  remaining: number;
  resetsAt: Date;
};
export type AiChatNextAction = { label: string; target: { type: 'review' } };
export type AiChatDone = {
  outOfCurriculum: boolean;
  refused: boolean;
  /** Coach turns only, and only when the model chose one (chat-spec §6.2). */
  nextActions?: AiChatNextAction[];
};
export type AiChatStreamError = {
  code: string;
  retryAfterSeconds?: number;
  retryAt?: Date;
  refunded: boolean;
};

/**
 * Where an answer goes (chat-spec §6.1). `meta` comes first; an answer ends
 * with `citations` (each with its `label`, as in `AiChatAnswerDto`) and
 * `done`, or with `error` when it broke off. Errors
 * before `meta` are thrown instead and use the normal error envelope.
 */
export interface AiChatSink {
  meta(meta: AiChatMeta): void;
  delta(text: string): void;
  citations(items: AiLabelledCitation[]): void;
  done(done: AiChatDone): void;
  error(error: AiChatStreamError): void;
  end(request: Request, response: Response): void;
}

/** `Accept: text/event-stream`: headers go out with the first event. */
export class AiChatSseSink implements AiChatSink {
  constructor(private readonly response: Response) {}

  private send(event: string, data: object): void {
    // The learner went away; the turn is still settled by the service.
    if (this.response.destroyed) return;
    if (!this.response.headersSent) {
      this.response.status(200);
      this.response.setHeader(
        'Content-Type',
        'text/event-stream; charset=utf-8',
      );
      // nginx would otherwise hold the events back until the answer is done.
      this.response.setHeader('X-Accel-Buffering', 'no');
      this.response.flushHeaders();
    }
    this.response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  meta = (meta: AiChatMeta) => this.send('meta', meta);
  delta = (text: string) => this.send('delta', { text });
  citations = (items: AiLabelledCitation[]) =>
    this.send('citations', { items });
  done = (done: AiChatDone) => this.send('done', done);
  error = (error: AiChatStreamError) => this.send('error', error);
  end = () => void this.response.end();
}

/** The fallback for clients that cannot read a stream: one success envelope. */
export class AiChatJsonSink implements AiChatSink {
  private answer?: AiChatAnswerDto;

  meta(meta: AiChatMeta): void {
    this.answer = {
      ...meta,
      text: '',
      citations: [],
      outOfCurriculum: false,
      refused: false,
      incomplete: false,
    };
  }

  delta(text: string): void {
    if (this.answer) this.answer.text += text;
  }

  citations(items: AiLabelledCitation[]): void {
    if (this.answer) this.answer.citations = items;
  }

  done(done: AiChatDone): void {
    Object.assign(this.answer ?? {}, done);
  }

  /** After `meta` an error means: charged, and the text is all there is. */
  error(error: AiChatStreamError): void {
    if (this.answer) Object.assign(this.answer, { incomplete: true, error });
  }

  end(request: Request, response: Response): void {
    // No answer: the learner went away before one started.
    if (this.answer === undefined) return void response.end();
    response
      .status(200)
      .json(
        toSuccessEnvelope(this.answer, resolveRequestId(request, response)),
      );
  }
}
