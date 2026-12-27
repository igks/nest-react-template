import { jest } from '@jest/globals';
import { TooManyAttempts } from '../http/too-many-attempts.js';
import { LoginLimits } from './login-limits.js';

const email = 'ann@example.test';
const home = '203.0.113.1';
const second = 1000;
const hour = 60 * 60 * second;

describe('LoginLimits', () => {
  let now: number;
  let limits: LoginLimits;
  let addresses: number;
  let accounts: number;

  beforeEach(() => {
    now = 1_000_000;
    addresses = 0;
    accounts = 0;
    limits = new LoginLimits();
    jest.spyOn(Date, 'now').mockImplementation(() => now);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function newAddress(): string {
    const next = addresses++;
    return `10.${next >> 16}.${(next >> 8) & 255}.${next & 255}`;
  }

  const newAccount = () => `user-${accounts++}@example.test`;

  const onAccount = () => limits.start(email, newAddress());

  const fromHome = () => limits.start(newAccount(), home);

  function delayOf(attempt: () => unknown): number {
    try {
      attempt();
      return 0;
    } catch (error) {
      if (error instanceof TooManyAttempts) {
        return error.retryAfter;
      }
      throw error;
    }
  }

  function start<T>(attempt: () => T): T {
    try {
      return attempt();
    } catch (error) {
      if (!(error instanceof TooManyAttempts)) {
        throw error;
      }
      now += error.retryAfter * second;
      return attempt();
    }
  }

  function fail(times: number, attempt: () => unknown): void {
    for (let i = 0; i < times; i++) {
      start(attempt);
    }
  }

  function delaysAfter(times: number, attempt: () => unknown): number[] {
    return Array.from({ length: times }, () => {
      start(attempt);
      return delayOf(attempt);
    });
  }

  it('makes the delay for one account grow, up to a minute', () => {
    fail(5, onAccount);
    expect(delaysAfter(9, onAccount)).toEqual([1, 2, 4, 8, 16, 32, 60, 60, 60]);
  });

  it('makes the delay for one IP grow, up to 15 minutes', () => {
    fail(20, fromHome);
    expect(delaysAfter(12, fromHome)).toEqual([
      1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 900, 900,
    ]);
  });

  it('does not extend a delay when someone tries during it', () => {
    fail(8, onAccount);
    expect(delayOf(onAccount)).toBe(4);
    now += 3 * second;
    expect(delayOf(onAccount)).toBe(1);
    now += second;
    expect(delayOf(onAccount)).toBe(0);
  });

  it('counts attempts that are still running', () => {
    const delays = Array.from({ length: 50 }, () => delayOf(onAccount));
    expect(delays.filter((delay) => delay === 0)).toHaveLength(6);
  });

  it('starts again after a login', () => {
    fail(9, onAccount);
    start(onAccount).succeeded();
    fail(5, onAccount);
    expect(delayOf(onAccount)).toBe(0);
  });

  it('starts again after an hour without attempts', () => {
    fail(9, onAccount);
    fail(21, fromHome);
    now += hour;
    fail(5, onAccount);
    expect(delayOf(onAccount)).toBe(0);
    fail(20, fromHome);
    expect(delayOf(fromHome)).toBe(0);
  });

  it('treats an email in other letter case as the same account', () => {
    fail(5, onAccount);
    limits.start(` ${email.toUpperCase()} `, newAddress());
    expect(delayOf(onAccount)).toBe(1);
  });

  it('keeps other accounts and other IPs out of a delay', () => {
    fail(6, onAccount);
    expect(delayOf(() => limits.start(newAccount(), newAddress()))).toBe(0);
    fail(21, fromHome);
    expect(delayOf(() => limits.start(newAccount(), newAddress()))).toBe(0);
  });

  it('does not let strangers delay an IP that logged in before', () => {
    limits.start(email, home).succeeded();
    fail(20, onAccount);
    expect(delayOf(onAccount)).toBe(60);
    expect(delayOf(() => limits.start(email, home))).toBe(0);
  });

  it('still limits an IP that logged in before', () => {
    limits.start(email, home).succeeded();
    const attempt = () => limits.start(email, home);
    fail(6, attempt);
    expect(delayOf(attempt)).toBe(1);
  });

  it('does not count logins against an IP', () => {
    for (let i = 0; i < 50; i++) {
      fromHome().succeeded();
    }
    expect(delayOf(fromHome)).toBe(0);
  });

  it('does not let a login with an own account reset the limit of an IP', () => {
    fail(22, fromHome);
    start(fromHome).succeeded();
    fail(1, fromHome);
    expect(delayOf(fromHome)).toBe(4);
  });

  it('does not let a login lift a delay caused by another attempt', () => {
    fail(19, fromHome);
    const own = fromHome();
    fromHome();
    own.succeeded();
    expect(delayOf(fromHome)).toBe(1);
  });

  it('counts a whole IPv6 /64 as one IP', () => {
    const from = (ip: string) => () => limits.start(newAccount(), ip);
    fail(21, from('2001:db8:0:1::1'));
    expect(delayOf(from('2001:db8:0:1:ffff::2'))).toBe(1);
    expect(delayOf(from('2001:db8:0:2::1'))).toBe(0);
  });

  it('keeps a bounded number of entries', () => {
    for (let i = 0; i < 15_000; i++) {
      limits.start(newAccount(), newAddress()).succeeded();
      limits.start(newAccount(), newAddress());
    }
    expect(limits.size).toBeLessThanOrEqual(20_000);
  });
});
