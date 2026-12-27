import type { LoggerService } from '@nestjs/common';
import type { Logger } from 'pino';

// Sends the framework's own messages to the JSON log. Nest passes the context
// (a class name) as the last argument, and sometimes a stack before it.
export class NestLogger implements LoggerService {
  constructor(private readonly logger: Logger) {}

  log(message: unknown, ...rest: unknown[]): void {
    this.write('info', message, rest);
  }

  warn(message: unknown, ...rest: unknown[]): void {
    this.write('warn', message, rest);
  }

  error(message: unknown, ...rest: unknown[]): void {
    this.write('error', message, rest);
  }

  fatal(message: unknown, ...rest: unknown[]): void {
    this.write('fatal', message, rest);
  }

  private write(
    level: 'info' | 'warn' | 'error' | 'fatal',
    message: unknown,
    rest: unknown[],
  ): void {
    const context = rest.at(-1);
    const details = rest.slice(0, -1).filter((item) => item !== undefined);
    const fields = {
      context,
      details: details.length > 0 ? details : undefined,
    };
    if (typeof message === 'string') {
      this.logger[level](fields, message);
    } else if (message instanceof Error) {
      this.logger[level]({ ...fields, err: message }, message.message);
    } else {
      this.logger[level]({ ...fields, data: message });
    }
  }
}
