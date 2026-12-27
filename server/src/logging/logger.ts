import { AsyncLocalStorage } from 'node:async_hooks';
import { type DestinationStream, type Logger, pino } from 'pino';

// Every line logged while a request is handled carries that request's ID.
export const currentRequest = new AsyncLocalStorage<{ requestId: string }>();

export function createLogger(destination?: DestinationStream): Logger {
  return pino(
    {
      base: undefined,
      timestamp: pino.stdTimeFunctions.isoTime,
      mixin: () => ({ ...currentRequest.getStore() }),
      formatters: {
        level: (label) => ({ level: label }),
        log: (fields) => redact(fields) as Record<string, unknown>,
      },
      serializers: { err: describeError },
    },
    destination,
  );
}

const secretName = /passw|token|secret|cookie|authorization/i;

// A safety net for logged objects. It cannot see secrets inside message text.
function redact(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(redact);
  }
  if (!isPlainObject(value)) {
    return value;
  }
  return Object.fromEntries(
    Object.entries(value).map(([name, item]) => [
      name,
      secretName.test(name) ? '[redacted]' : redact(item),
    ]),
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

// Copies known fields only: a TypeORM error also holds the query parameters,
// which can be password hashes or personal data.
function describeError(error: unknown, depth = 0): unknown {
  if (!(error instanceof Error)) {
    return redact(error);
  }
  const nested = (value: unknown) =>
    value instanceof Error && depth < 5
      ? describeError(value, depth + 1)
      : undefined;
  return {
    type: error.name,
    message: error.message,
    code: 'code' in error ? error.code : undefined,
    stack: error.stack,
    cause: nested(error.cause),
    errors:
      error instanceof AggregateError ? error.errors.map(nested) : undefined,
  };
}
