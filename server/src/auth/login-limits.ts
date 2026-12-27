import { Injectable } from '@nestjs/common';
import { ipKeyGenerator } from 'express-rate-limit';
import { TooManyAttempts } from '../http/too-many-attempts.js';
import { normalizeEmail } from '../users/email.js';

const second = 1000;
const minute = 60 * second;
const hour = 60 * minute;
const day = 24 * hour;
const maxEntries = 10_000;

interface Limit {
  free: number;
  maxDelay: number;
}

const perIp: Limit = { free: 20, maxDelay: 15 * minute };
const perAccount: Limit = { free: 5, maxDelay: minute };

interface Attempts {
  count: number;
  blockedUntil: number;
}

export interface LoginAttempt {
  succeeded(): void;
}

@Injectable()
export class LoginLimits {
  private readonly attempts = new ExpiringMap<Attempts>(hour);
  private readonly knownIps = new ExpiringMap<true>(30 * day);

  get size(): number {
    return this.attempts.size + this.knownIps.size;
  }

  start(email: string, ip: string): LoginAttempt {
    const ipKey = `ip ${ipKeyGenerator(ip, 64)}`;
    const account = `account ${normalizeEmail(email)}`;
    const accountAtIp = `${ipKey} ${account}`;
    const accountKey = this.knownIps.get(accountAtIp) ? accountAtIp : account;

    this.refuseDuringDelay(ipKey, accountKey);
    const { blockedUntil } = this.count(ipKey, perIp);
    this.count(accountKey, perAccount);

    return {
      succeeded: () => {
        this.attempts.delete(accountKey);
        this.knownIps.set(accountAtIp, true);
        this.uncount(ipKey, blockedUntil);
      },
    };
  }

  private refuseDuringDelay(...keys: string[]): void {
    const blockedUntil = Math.max(
      ...keys.map((key) => this.attempts.get(key)?.blockedUntil ?? 0),
    );
    const wait = Math.ceil((blockedUntil - Date.now()) / second);
    if (wait > 0) {
      throw new TooManyAttempts(
        `Too many login attempts. Try again in ${wait} s`,
        wait,
      );
    }
  }

  private count(key: string, { free, maxDelay }: Limit): Attempts {
    const count = (this.attempts.get(key)?.count ?? 0) + 1;
    const delay =
      count > free ? Math.min(second * 2 ** (count - free - 1), maxDelay) : 0;
    const attempts = { count, blockedUntil: Date.now() + delay };
    this.attempts.set(key, attempts);
    return attempts;
  }

  private uncount(key: string, ownBlock: number): void {
    const attempts = this.attempts.get(key);
    if (attempts) {
      const { count, blockedUntil } = attempts;
      this.attempts.set(key, {
        count: count - 1,
        blockedUntil: blockedUntil === ownBlock ? 0 : blockedUntil,
      });
    }
  }
}

class ExpiringMap<T> {
  private readonly entries = new Map<string, { value: T; expiresAt: number }>();

  constructor(private readonly lifetime: number) {}

  get size(): number {
    return this.entries.size;
  }

  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    return entry && entry.expiresAt > Date.now() ? entry.value : undefined;
  }

  set(key: string, value: T): void {
    this.entries.delete(key);
    this.entries.set(key, { value, expiresAt: Date.now() + this.lifetime });
    if (this.entries.size > maxEntries) {
      const [oldest] = this.entries.keys();
      this.entries.delete(oldest!);
    }
  }

  delete(key: string): void {
    this.entries.delete(key);
  }
}
