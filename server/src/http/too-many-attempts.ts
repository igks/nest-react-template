import { HttpException, HttpStatus } from '@nestjs/common';

export class TooManyAttempts extends HttpException {
  constructor(
    message: string,
    readonly retryAfter: number,
  ) {
    super(message, HttpStatus.TOO_MANY_REQUESTS);
  }
}
