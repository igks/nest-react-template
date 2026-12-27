import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { Response } from 'express';
import type { Logger } from 'pino';
import { TooManyAttempts } from './too-many-attempts.js';

// The body of every error response.
export class ErrorBody {
  @ApiProperty({ type: 'integer' })
  statusCode!: number;

  @ApiProperty()
  message!: string;

  @ApiPropertyOptional({ description: 'What is wrong with each field' })
  details?: string[];
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
  constructor(private readonly logger: Logger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const body = errorBody(exception);
    if (body.statusCode >= 500) {
      this.logger.error({ err: exception }, 'request failed');
    }
    if (response.headersSent) {
      // Too late for an error response; do not let a partial body look whole.
      response.destroy();
      return;
    }
    if (exception instanceof TooManyAttempts) {
      response.setHeader('Retry-After', exception.retryAfter);
    }
    response.status(body.statusCode).json(body);
  }
}

function errorBody(exception: unknown): ErrorBody {
  if (!(exception instanceof HttpException) || exception.getStatus() === 500) {
    return { statusCode: 500, message: 'Internal server error' };
  }
  const statusCode = exception.getStatus();
  if (exception.cause instanceof SyntaxError) {
    // The parser's message quotes the body, which may hold a password.
    return { statusCode, message: 'Invalid JSON' };
  }
  const details = validationMessages(exception.getResponse());
  return details
    ? { statusCode, message: 'Validation failed', details }
    : { statusCode, message: exception.message };
}

// ValidationPipe puts its list of messages in the "message" field.
function validationMessages(response: string | object): string[] | undefined {
  return typeof response === 'object' &&
    'message' in response &&
    Array.isArray(response.message)
    ? response.message
    : undefined;
}
