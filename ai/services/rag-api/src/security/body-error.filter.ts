import { type ArgumentsHost, BadRequestException, Catch } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { Response } from 'express';

/**
 * A body the parsers refuse must not come back in the answer. Their errors
 * quote it (`Unexpected token ... is not valid JSON`) and Nest would send that
 * message on, so they are answered here with their status and a fixed code.
 * Every other exception keeps Nest's handling.
 */
@Catch()
export class BodyErrorFilter extends BaseExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const status = bodyErrorStatus(exception);
    if (status === null) return super.catch(exception, host);
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(status)
      .json({ error: { code: 'REQUEST_VALIDATION_FAILED' } });
  }
}

function bodyErrorStatus(exception: unknown): number | null {
  if (typeof exception !== 'object' || exception === null) return null;
  // Nest rethrows the JSON parser's SyntaxError as a BadRequestException with
  // the parser's message. A route's own 400 carries `{ error: { code } }`.
  if (exception instanceof BadRequestException) {
    const answer = exception.getResponse();
    const generic =
      typeof answer === 'object' &&
      'error' in answer &&
      typeof answer.error === 'string';
    return generic ? 400 : null;
  }
  // Other body-parser errors (too large, bad charset) carry `type`.
  return 'type' in exception &&
    'statusCode' in exception &&
    typeof exception.statusCode === 'number'
    ? exception.statusCode
    : null;
}
