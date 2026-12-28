import { Injectable } from '@nestjs/common';
import { ipKeyGenerator } from 'express-rate-limit';
import { TooManyAttempts } from '../http/too-many-attempts.js';
import { ExpiringMap } from './expiring-map.js';

const second = 1000;
const minute = 60 * second;
const hour = 60 * minute;
const maxRequestsPerIp = 20;
const maxMailsPerAccount = 3;
const maxMailsPerDay = 80;

export type MailStart =
  | { allowed: true; finished: (sent: boolean) => void }
  | {
      allowed: false;
      reason:
        | 'another mail is under way'
        | 'limit of the account'
        | 'daily limit of all accounts';
    };

@Injectable()
export class ResetLinkLimits {
  private readonly requests = new ExpiringMap<{ count: number; end: number }>(
    hour,
  );
  private readonly mailTimes = new ExpiringMap<number[]>(hour);
  private readonly underWay = new Set<number>();
  private today = { date: '', mails: 0 };

  countRequest(ip: string): void {
    const key = ipKeyGenerator(ip, 64);
    const now = Date.now();
    const current = this.requests.get(key);
    const { count, end } =
      current && current.end > now ? current : { count: 0, end: now + hour };
    if (count >= maxRequestsPerIp) {
      throw new TooManyAttempts(
        `Too many requests for a link. Try again in ${Math.ceil((end - now) / minute)} min`,
        Math.ceil((end - now) / second),
      );
    }
    this.requests.set(key, { count: count + 1, end });
  }

  startMail(userId: number): MailStart {
    if (this.underWay.has(userId)) {
      return { allowed: false, reason: 'another mail is under way' };
    }
    if (this.recentMails(userId).length >= maxMailsPerAccount) {
      return { allowed: false, reason: 'limit of the account' };
    }
    const date = new Date(Date.now()).toISOString().slice(0, 10);
    if (this.today.date !== date) {
      this.today = { date, mails: 0 };
    }
    if (this.today.mails >= maxMailsPerDay) {
      return { allowed: false, reason: 'daily limit of all accounts' };
    }

    this.today.mails++;
    this.underWay.add(userId);
    return {
      allowed: true,
      finished: (sent) => {
        this.underWay.delete(userId);
        if (sent) {
          this.mailTimes.set(String(userId), [
            ...this.recentMails(userId),
            Date.now(),
          ]);
        }
      },
    };
  }

  private recentMails(userId: number): number[] {
    const since = Date.now() - hour;
    const times = this.mailTimes.get(String(userId)) ?? [];
    return times.filter((time) => time > since);
  }
}
