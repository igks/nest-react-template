import { HttpException, HttpStatus } from '@nestjs/common';
import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';

// Keep at or below client_max_body_size in Nginx.
export const jsonBodyLimit = '16kb';

// Node checks these every 30 seconds, so a slow client can last a bit longer.
export const timeouts = {
  headersTimeout: 10_000,
  requestTimeout: 30_000,
};

// The API serves only JSON, so a browser never needs to load or run anything
// from it.
export function securityHeaders(): RequestHandler {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    },
  });
}

// The docs page is a web page with its own scripts and inline styles.
export function docsSecurityHeaders(): RequestHandler {
  return helmet.contentSecurityPolicy({
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      imgSrc: ["'self'", 'data:'],
      styleSrc: ["'self'", "'unsafe-inline'"],
      frameAncestors: ["'none'"],
    },
  });
}

// Per client IP, for all paths together. It counts in memory, which is enough
// because the API runs as one process.
export function globalRateLimit(limit = 300): RequestHandler {
  return rateLimit({
    windowMs: 60_000,
    limit,
    ipv6Subnet: 64, // one IPv6 user owns a whole /64
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_request, _response, next) => {
      next(
        new HttpException('Too many requests', HttpStatus.TOO_MANY_REQUESTS),
      );
    },
  });
}
