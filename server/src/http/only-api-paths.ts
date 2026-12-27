import { NotFoundException } from '@nestjs/common';
import type { RequestHandler } from 'express';

// Nest answers unknown paths only below its global prefix. Without this, other
// paths would get the HTML page of Express.
export const onlyApiPaths: RequestHandler = (request, _response, next) => {
  const known = /^\/api(\/|$)/i.test(request.path);
  next(known ? undefined : new NotFoundException('Not found'));
};
