import type { components } from './api-schema';

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';
type ErrorBody = Partial<components['schemas']['ErrorBody']>;

export class HttpError extends Error {
  readonly status: number;
  readonly details: string[];

  constructor(status: number, { message, details }: ErrorBody) {
    super(message ?? `Request failed with status ${status}`);
    this.status = status;
    this.details = details ?? [];
  }
}

export interface RequestOptions {
  method?: HttpMethod;
  headers?: Record<string, string>;
  body?: unknown;
  keepalive?: boolean;
}

export async function request(
  path: string,
  { method = 'GET', headers, body, keepalive }: RequestOptions = {},
): Promise<Response> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: {
      ...headers,
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    keepalive,
  });
  if (!response.ok) {
    throw new HttpError(
      response.status,
      await response.json().catch(() => ({})),
    );
  }
  return response;
}

export function isLinkRefused(error: unknown): error is HttpError {
  return (
    error instanceof HttpError &&
    error.status === 400 &&
    error.details.length === 0
  );
}
