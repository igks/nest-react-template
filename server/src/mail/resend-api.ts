import { Injectable } from '@nestjs/common';
import { AppConfig } from '../config/app-config.js';

export interface Mail {
  kind: string;
  to: string;
  subject: string;
  text: string;
}

export type SendResult =
  | { status: 'sent' }
  | { status: 'failed'; reason: string; retryAfter?: number }
  | { status: 'refused'; reason: string };

const inProgress = 'concurrent_idempotent_requests';
const quotaErrors = ['daily_quota_exceeded', 'monthly_quota_exceeded'];
const knownErrors = [
  inProgress,
  ...quotaErrors,
  'application_error',
  'rate_limit_exceeded',
  'service_unavailable',
  'invalid_idempotency_key',
  'invalid_idempotent_request',
  'invalid_permission',
  'missing_api_key',
  'missing_required_field',
  'restricted_api_key',
  'suspended_api_key',
  'validation_error',
];

@Injectable()
export class ResendApi {
  constructor(private readonly config: AppConfig) {}

  async send(
    { to, subject, text }: Mail,
    idempotencyKey: string,
    signal: AbortSignal,
  ): Promise<SendResult> {
    const { mail, appOrigin } = this.config;
    if (!mail) {
      return { status: 'refused', reason: 'mail is turned off' };
    }
    const from = `"${new URL(appOrigin).hostname}" <${mail.from}>`;
    try {
      const response = await fetch(`${mail.apiUrl}/emails`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${mail.apiToken}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
          'User-Agent': 'app-api/1.0',
        },
        body: JSON.stringify({ from, to: [to], subject, text }),
        redirect: 'manual',
        signal,
      });
      return await readResult(response);
    } catch {
      return {
        status: 'failed',
        reason: signal.aborted ? 'no answer in time' : 'no connection',
      };
    }
  }
}

async function readResult(response: Response): Promise<SendResult> {
  if (response.ok) {
    await response.body?.cancel();
    return { status: 'sent' };
  }
  const { status } = response;
  const name = await readErrorName(response);
  const reason = name ? `${status} ${name}` : String(status);
  return isTemporary(status, name)
    ? { status: 'failed', reason, ...readRetryAfter(response) }
    : { status: 'refused', reason };
}

async function readErrorName(response: Response): Promise<string | undefined> {
  const text = await response.text();
  try {
    const body: unknown = JSON.parse(text);
    return knownErrors.find(
      (known) => known === (body as { name?: unknown } | null)?.name,
    );
  } catch {
    return undefined;
  }
}

function isTemporary(status: number, name = ''): boolean {
  if (status === 429) {
    return !quotaErrors.includes(name);
  }
  return status === 408 || status >= 500 || name === inProgress;
}

function readRetryAfter({ headers }: Response): { retryAfter?: number } {
  const value = headers.get('Retry-After') ?? '';
  return /^\d+$/.test(value) ? { retryAfter: Number(value) * 1000 } : {};
}
