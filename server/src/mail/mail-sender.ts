import { randomUUID } from 'node:crypto';
import {
  type BeforeApplicationShutdown,
  Injectable,
  Logger,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { type Mail, ResendApi, type SendResult } from './resend-api.js';

const second = 1000;
const attemptTime = 10 * second;
const totalTime = 55 * second;
const delays = [2 * second, 4 * second, 8 * second, 16 * second];
const maxMails = 100;

@Injectable()
export class MailSender
  implements BeforeApplicationShutdown, OnApplicationShutdown
{
  private readonly logger = new Logger(MailSender.name);
  private readonly sending = new Set<Promise<boolean>>();
  private readonly shutdown = new AbortController();

  constructor(private readonly api: ResendApi) {}

  async send(mail: Mail): Promise<boolean> {
    if (this.sending.size >= maxMails) {
      return this.giveUp(mail, 'too many mails');
    }
    const sending = this.sendWithRetries(mail).catch(() =>
      this.giveUp(mail, 'unexpected error'),
    );
    this.sending.add(sending);
    try {
      return await sending;
    } finally {
      this.sending.delete(sending);
    }
  }

  beforeApplicationShutdown(): void {
    this.shutdown.abort();
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.all(this.sending);
  }

  private async sendWithRetries(mail: Mail): Promise<boolean> {
    const idempotencyKey = randomUUID();
    const end = Date.now() + totalTime;
    for (let attempt = 0; ; attempt++) {
      const result = await this.attempt(mail, idempotencyKey, end);
      if (result.status === 'sent') {
        return true;
      }
      const delay = delays[attempt];
      if (result.status === 'refused' || delay === undefined) {
        return this.giveUp(mail, result.reason);
      }
      const wait = Math.max(delay, result.retryAfter ?? 0);
      if (Date.now() + wait >= end || !(await this.wait(wait))) {
        return this.giveUp(mail, result.reason);
      }
    }
  }

  private async attempt(
    mail: Mail,
    idempotencyKey: string,
    end: number,
  ): Promise<SendResult> {
    const controller = new AbortController();
    const time = Math.min(attemptTime, end - Date.now());
    const timer = setTimeout(() => controller.abort(), time);
    try {
      return await this.api.send(mail, idempotencyKey, controller.signal);
    } finally {
      clearTimeout(timer);
    }
  }

  private wait(time: number): Promise<boolean> {
    const { signal } = this.shutdown;
    return new Promise((resolve) => {
      if (signal.aborted) {
        resolve(false);
        return;
      }
      const stop = () => {
        clearTimeout(timer);
        resolve(false);
      };
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', stop);
        resolve(true);
      }, time);
      signal.addEventListener('abort', stop, { once: true });
    });
  }

  private giveUp({ kind }: Mail, reason: string): false {
    this.logger.error({ event: 'mail given up', kind, reason });
    return false;
  }
}
