import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Logger } from 'pino';
import type { NodeEnv } from './config/app-config.js';
import { ErrorFilter } from './http/error-filter.js';
import {
  globalRateLimit,
  jsonBodyLimit,
  securityHeaders,
  timeouts,
} from './http/hardening.js';
import { onlyApiPaths } from './http/only-api-paths.js';
import { requestLog } from './http/request-log.js';
import { serveApiDocs } from './openapi.js';

// Expects an app created with "bodyParser: false". CORS stays off: the page
// and the API share one origin.
export function configureApp(
  app: NestExpressApplication,
  logger: Logger,
  nodeEnv: NodeEnv,
): void {
  // Believe X-Forwarded-For only from a proxy on this machine.
  app.set('trust proxy', 'loopback');
  Object.assign(app.getHttpServer(), timeouts);

  // In this order, so refused requests are logged and cost no body parsing.
  app.use(requestLog(logger));
  app.use(securityHeaders());
  app.use(globalRateLimit());
  app.use(onlyApiPaths);
  app.useBodyParser('json', { limit: jsonBodyLimit });

  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalFilters(new ErrorFilter(logger));

  if (nodeEnv !== 'production') {
    serveApiDocs(app);
  }
}
