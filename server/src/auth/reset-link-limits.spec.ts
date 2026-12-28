import { jest } from '@jest/globals';
import { TooManyAttempts } from '../http/too-many-attempts.js';
import { ResetLinkLimits } from './reset-link-limits.js';

const minute = 60 * 1000;
const hour = 60 * minute;

describe('ResetLinkLimits', () => {
  let now: number;
  let limits: ResetLinkLimits;

  beforeEach(() => {
    now = Date.parse('2026-01-01T10:00:00Z');
    limits = new ResetLinkLimits();
    jest.spyOn(Date, 'now').mockImplementation(() => now);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function send(userId: number): string {
    const start = limits.startMail(userId);
    if (start.allowed) {
      start.finished(true);
      return 'sent';
    }
    return start.reason;
  }

  function retryAfter(ip: string): number {
    try {
      limits.countRequest(ip);
      return 0;
    } catch (error) {
      expect(error).toBeInstanceOf(TooManyAttempts);
      return (error as TooManyAttempts).retryAfter;
    }
  }

  function askTimes(times: number, ip: string): number[] {
    return Array.from({ length: times }, () => retryAfter(ip));
  }

  it('allows 3 mails per account in any hour', () => {
    expect(send(1)).toBe('sent');
    now += 30 * minute;
    expect([send(1), send(1), send(1)]).toEqual([
      'sent',
      'sent',
      'limit of the account',
    ]);
    expect(send(2)).toBe('sent');
    now += 30 * minute;
    expect([send(1), send(1)]).toEqual(['sent', 'limit of the account']);
  });

  it('does not count a failed mail for the account', () => {
    for (let mail = 0; mail < 5; mail++) {
      const start = limits.startMail(1);
      expect(start.allowed).toBe(true);
      if (start.allowed) {
        start.finished(false);
      }
    }
  });

  it('allows one mail at a time per account', () => {
    const first = limits.startMail(1);
    expect(send(1)).toBe('another mail is under way');
    expect(send(2)).toBe('sent');
    if (first.allowed) {
      first.finished(false);
    }
    expect(send(1)).toBe('sent');
  });

  it('allows 80 mails a day in total, also counting failed ones', () => {
    for (let userId = 1; userId <= 80; userId++) {
      const start = limits.startMail(userId);
      expect(start.allowed).toBe(true);
      if (start.allowed) {
        start.finished(userId % 2 === 0);
      }
    }
    expect(send(81)).toBe('daily limit of all accounts');
    now = Date.parse('2026-01-01T23:59:59Z');
    expect(send(81)).toBe('daily limit of all accounts');
    now = Date.parse('2026-01-02T00:00:00Z');
    expect(send(81)).toBe('sent');
  });

  it('allows 20 requests an hour per client', () => {
    expect(askTimes(20, '203.0.113.1')).toEqual(Array(20).fill(0));
    expect(retryAfter('203.0.113.1')).toBe(3600);
    expect(retryAfter('203.0.113.2')).toBe(0);
    now += hour - 1000;
    expect(retryAfter('203.0.113.1')).toBe(1);
    now += 1000;
    expect(retryAfter('203.0.113.1')).toBe(0);
  });

  it('counts a whole IPv6 /64 as one client', () => {
    askTimes(20, '2001:db8:0:1::1');
    expect(retryAfter('2001:db8:0:1:ffff::2')).toBe(3600);
    expect(retryAfter('2001:db8:0:2::1')).toBe(0);
  });
});
