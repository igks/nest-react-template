import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import type { Logger } from 'pino';
import { currentRequest } from '../logging/logger.js';

// Gives each request an ID, returned as X-Request-Id, and logs one line per
// request. Headers, bodies and the query string are never logged. An ID sent
// by the client is ignored, so nobody can forge log entries.
export function requestLog(logger: Logger): RequestHandler {
  return (request, response, next) => {
    const requestId = randomUUID();
    const start = performance.now();
    const { method, ip, path } = request;
    response.setHeader('X-Request-Id', requestId);

    response.once('close', () => {
      logger.info(
        {
          requestId,
          method,
          path,
          ip,
          status: response.statusCode,
          durationMs: Math.round(performance.now() - start),
          aborted: response.writableFinished ? undefined : true,
        },
        'request',
      );
    });

    currentRequest.run({ requestId }, next);
  };
}
