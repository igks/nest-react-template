import { ipKeyGenerator } from 'express-rate-limit';
import type { AppConfig } from '../config/app-config.js';
import { TooManyAttempts } from '../http/too-many-attempts.js';
import { ExpiringMap } from './expiring-map.js';

const second = 1000;
const minute = 60 * second;
const hour = 60 * minute;
const maxRequestsPerIp = 20;
const maxMailsPerAccount = 3;

export const maxRegistrationMailsPerDay = 40;

export function maxResetMailsPerDay({
  emailVerificationEnabled,
}: AppConfig): number {
  return emailVerificationEnabled ? 40 : 80;
}

export type MailStart =
  | { allowed: true; finished: (sent: boolean) => void }
  | {
      allowed: false;
      reason:
        | 'another mail is under way'
        | 'limit of the account'
        | 'daily limit of all accounts';
    };

export class LinkLimits {
  private readonly requests = new ExpiringMap<{ count: number; end: number }>(
    hour,
  );
  private readonly mailTimes = new ExpiringMap<number[]>(hour);
  private readonly underWay = new Set<string>();
  private today = { date: '', mails: 0 };

  constructor(private readonly maxMailsPerDay: number) {}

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

  startMail(key: string): MailStart {
    if (this.underWay.has(key)) {
      return { allowed: false, reason: 'another mail is under way' };
    }
    if (this.recentMails(key).length >= maxMailsPerAccount) {
      return { allowed: false, reason: 'limit of the account' };
    }
    const date = new Date(Date.now()).toISOString().slice(0, 10);
    if (this.today.date !== date) {
      this.today = { date, mails: 0 };
    }
    if (this.today.mails >= this.maxMailsPerDay) {
      return { allowed: false, reason: 'daily limit of all accounts' };
    }

    this.today.mails++;
    this.underWay.add(key);
    return {
      allowed: true,
      finished: (sent) => {
        this.underWay.delete(key);
        if (sent) {
          this.mailTimes.set(key, [...this.recentMails(key), Date.now()]);
        }
      },
    };
  }

  private recentMails(key: string): number[] {
    const since = Date.now() - hour;
    const times = this.mailTimes.get(key) ?? [];
    return times.filter((time) => time > since);
  }
}
