import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Inject,
  Logger,
  Post,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';

import { APP_CONFIG, type AppConfig, embeddingModelName } from '../config/env';
import { errorCode } from '../database/migrate';
import { PG_POOL } from '../database/pg-pool';
import {
  CHAT_PROVIDER,
  type ChatProvider,
  ProviderError,
} from '../provider/chat-provider';
import { parseRetrieveBody } from './retrieve-request';
import { type Queryable, retrieve, type RetrievalResult } from './retrieval';

/** The part of the HTTP response this route needs: when the caller is gone. */
type Closable = { on(event: 'close', listener: () => void): unknown };

/**
 * `POST /internal/v1/retrieve`, behind the shared secret and the identity
 * backstop (src/security). The query is never logged and never echoed.
 */
@Controller('internal/v1')
export class RetrievalController {
  private readonly logger = new Logger(RetrievalController.name);

  constructor(
    @Inject(PG_POOL) private readonly db: Queryable,
    @Inject(CHAT_PROVIDER) private readonly provider: ChatProvider,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('retrieve')
  @HttpCode(200)
  async retrieve(
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Closable,
  ): Promise<{ results: RetrievalResult[] }> {
    const request = parseRetrieveBody(body);
    if (!request)
      throw new BadRequestException({
        error: { code: 'REQUEST_VALIDATION_FAILED' },
      });
    // Stops the provider call when the caller hangs up.
    const abort = new AbortController();
    response.on('close', () => abort.abort());
    try {
      const results = await retrieve(
        this.db,
        this.provider,
        request,
        {
          embeddingModel: embeddingModelName(this.config),
          minScore: this.config.retrievalMinScore,
        },
        abort.signal,
      );
      return { results };
    } catch (error) {
      // The code only: upstream text can quote the query or a key.
      if (error instanceof ProviderError)
        throw new ServiceUnavailableException({
          error: { code: `PROVIDER_${error.code.toUpperCase()}` },
        });
      // Not rethrown: Nest would log the message and the stack, and a database
      // error names the host and the user and can quote the connection string.
      // The code and the class name tell failures apart without quoting anything.
      // A caller that hung up is not a failure and is not logged.
      if (!abort.signal.aborted)
        this.logger.error(
          `Retrieval failed (${errorCode(error)}, ${errorClass(error)})`,
        );
      throw new ServiceUnavailableException({
        error: { code: 'RETRIEVAL_UNAVAILABLE' },
      });
    }
  }
}

/**
 * The error's class name when it looks like one, else its type. Read from the
 * value, not with `instanceof`: an error can come from another realm.
 */
export function errorClass(error: unknown): string {
  const name =
    typeof error === 'object' && error !== null && 'name' in error
      ? error.name
      : undefined;
  return typeof name === 'string' && /^[A-Za-z]{1,40}$/.test(name)
    ? name
    : typeof error;
}
