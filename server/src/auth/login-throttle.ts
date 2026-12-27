import { Injectable } from '@nestjs/common';
import { ipKeyGenerator } from 'express-rate-limit';
import { TooManyAttempts } from '../http/too-many-attempts.js';
import { normalizeEmail } from '../users/email.js';

const second = 1000;
const minute = 60 * second;
const forgetAttemptsAfter = 60 * minute;
const forgetAddressAfter = 30 * 24 * 60 * minute;
const maxEntries = 10_000;

interface Limit {
  free: number;
  maxDelay: number;
}

const perAddress: Limit = { free: 20, maxDelay: 15 * minute };
const perAccount: Limit = { free: 5, maxDelay: minute };

interface Attempts {
  count: number;
  blockedUntil: number;
}

export interface Attempt {
  succeeded(): void;
}

@Injectable()
export class LoginThrottle {
  private readonly attempts = new ExpiringMap<Attempts>(forgetAttemptsAfter);
  private readonly knownAddresses = new ExpiringMap<true>(forgetAddressAfter);

  get size(): number {
    return this.attempts.size + this.knownAddresses.size;
  }

  login(email: string, ip: string): Attempt {
    const address = addressKey(ip);
    const account = `account ${normalizeEmail(email)}`;
    const accountAtAddress = `${account} ${address}`;
    const accountKey = this.knownAddresses.get(accountAtAddress)
      ? accountAtAddress
      : account;
    this.count([address, perAddress], [accountKey, perAccount]);

    return {
      succeeded: () => {
        this.attempts.delete(accountKey);
        this.knownAddresses.set(accountAtAddress, true);
        const { count = 1 } = this.attempts.get(address) ?? {};
        this.attempts.set(address, { count: count - 1, blockedUntil: 0 });
      },
    };
  }

  registration(ip: string): void {
    this.count([`registration ${addressKey(ip)}`, perAddress]);
  }

  passwordChange(userId: number): Attempt {
    const key = `password ${userId}`;
    this.count([key, perAccount]);
    return { succeeded: () => this.attempts.delete(key) };
  }

  private count(...limits: [key: string, limit: Limit][]): void {
    const now = Date.now();
    const blockedUntil = Math.max(
      ...limits.map(([key]) => this.attempts.get(key)?.blockedUntil ?? 0),
    );
    if (blockedUntil > now) {
      throw new TooManyAttempts(Math.ceil((blockedUntil - now) / second));
    }
    for (const [key, { free, maxDelay }] of limits) {
      const count = (this.attempts.get(key)?.count ?? 0) + 1;
      const delay =
        count > free ? Math.min(second * 2 ** (count - free - 1), maxDelay) : 0;
      this.attempts.set(key, { count, blockedUntil: now + delay });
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

function addressKey(ip: string): string {
  return `address ${ipKeyGenerator(ip, 64)}`;
}
