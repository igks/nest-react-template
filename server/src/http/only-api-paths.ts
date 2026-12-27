import type { RequestHandler } from 'express';
import type { ErrorBody } from './error-filter.js';

// Nest handles errors only below its global prefix. Other paths would get the
// HTML error page of Express, which shows a stack trace outside production.
export const onlyApiPaths: RequestHandler = (request, response, next) => {
  if (/^\/api(\/|$)/i.test(request.path)) {
    next();
    return;
  }
  const body: ErrorBody = { statusCode: 404, message: 'Not found' };
  response.status(404).json(body);
};
