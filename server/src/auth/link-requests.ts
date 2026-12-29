import { Logger, type OnApplicationShutdown } from '@nestjs/common';
import type { MailSender } from '../mail/mail-sender.js';
import type { Mail } from '../mail/resend-api.js';
import { LinkLimits } from './link-limits.js';

export interface LinkRequest {
  userId?: number;
  mail?: { limitedBy: string; write: () => Promise<Mail> };
}

export abstract class LinkRequests implements OnApplicationShutdown {
  private readonly securityLog = new Logger('Security');
  private readonly logger = new Logger(this.constructor.name);
  private readonly running = new Set<Promise<void>>();
  private readonly limits: LinkLimits;

  constructor(
    private readonly name: string,
    maxMailsPerDay: number,
    private readonly mailSender: MailSender,
  ) {
    this.limits = new LinkLimits(maxMailsPerDay);
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.all(this.running);
  }

  protected handleLater(ip: string, find: () => Promise<LinkRequest>): void {
    this.countRequest(ip);
    const running = this.handle(find)
      .catch((error: unknown) => this.logger.error(error))
      .finally(() => this.running.delete(running));
    this.running.add(running);
  }

  private countRequest(ip: string): void {
    try {
      this.limits.countRequest(ip);
    } catch (error) {
      this.securityLog.warn({
        event: `${this.name} limited`,
        reason: 'limit of the client',
      });
      throw error;
    }
  }

  private async handle(find: () => Promise<LinkRequest>): Promise<void> {
    const { userId, mail } = await find();
    this.securityLog.log({ event: `${this.name} requested`, userId });
    if (!mail) {
      return;
    }
    const start = this.limits.startMail(mail.limitedBy);
    if (!start.allowed) {
      this.logLimit(userId, start.reason);
      return;
    }
    let sent = false;
    try {
      sent = await this.mailSender.send(await mail.write());
    } finally {
      start.finished(sent);
      this.logEnd(userId, sent);
    }
  }

  private logLimit(userId: number | undefined, reason: string): void {
    const entry = { event: `${this.name} limited`, userId, reason };
    if (reason === 'daily limit of all accounts') {
      this.securityLog.error(entry);
    } else {
      this.securityLog.warn(entry);
    }
  }

  private logEnd(userId: number | undefined, sent: boolean): void {
    if (sent) {
      this.securityLog.log({ event: `${this.name} mail sent`, userId });
    } else {
      this.securityLog.warn({ event: `${this.name} mail failed`, userId });
    }
  }
}
