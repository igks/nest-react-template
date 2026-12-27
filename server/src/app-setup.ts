import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Logger } from 'pino';
import { ErrorFilter } from './http/error-filter.js';
import { onlyApiPaths } from './http/only-api-paths.js';
import { requestLog } from './http/request-log.js';

// Expects an app created with "bodyParser: false".
export function configureApp(
  app: NestExpressApplication,
  logger: Logger,
): void {
  app.use(requestLog(logger));
  app.use(onlyApiPaths);
  app.useBodyParser('json');

  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
  app.useGlobalFilters(new ErrorFilter(logger));
}
