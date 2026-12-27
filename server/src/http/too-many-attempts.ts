import { HttpException, HttpStatus } from '@nestjs/common';

export class TooManyAttempts extends HttpException {
  constructor(readonly retryAfter: number) {
    super('Too many attempts', HttpStatus.TOO_MANY_REQUESTS);
  }
}
