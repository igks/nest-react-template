import { jest } from '@jest/globals';
import { LoginThrottle } from './login-throttle.js';

const email = 'ann@example.test';
const home = '203.0.113.1';
const minute = 60_000;

describe('login throttle', () => {
  let now: number;
  let throttle: LoginThrottle;
  let address: number;

  beforeEach(() => {
    now = 1_000_000;
    address = 0;
    throttle = new LoginThrottle();
    jest.spyOn(Date, 'now').mockImplementation(() => now);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const otherAddress = () => `198.51.${address >> 8}.${address++ & 255}`;

  function delayOf(attempt: () => unknown): number {
    try {
      attempt();
      return 0;
    } catch (error) {
      return (error as { retryAfter: number }).retryAfter;
    }
  }

  function failTimes(count: number, attempt: () => unknown): void {
    for (let i = 0; i < count; i++) {
      const delay = delayOf(attempt);
      if (delay > 0) {
        now += delay * 1000;
        attempt();
      }
    }
  }

  it('makes the delay for one account grow, up to a minute', () => {
    const attempt = () => throttle.login(email, otherAddress());
    failTimes(5, attempt);
    const delays: number[] = [];
    for (let i = 0; i < 9; i++) {
      attempt();
      delays.push(delayOf(attempt));
      now += delays.at(-1)! * 1000;
    }
    expect(delays).toEqual([1, 2, 4, 8, 16, 32, 60, 60, 60]);
  });

  it('does not extend a delay when someone tries during it', () => {
    const attempt = () => throttle.login(email, otherAddress());
    failTimes(8, attempt);
    expect(delayOf(attempt)).toBe(4);
    expect(delayOf(attempt)).toBe(4);
    now += 4000;
    expect(delayOf(attempt)).toBe(0);
  });

  it('counts attempts that are still running', () => {
    const attempts = Array.from({ length: 50 }, () =>
      delayOf(() => throttle.login(email, otherAddress())),
    );
    expect(attempts.filter((delay) => delay === 0)).toHaveLength(6);
  });

  it('starts again after a login or an hour without attempts', () => {
    const attempt = () => throttle.login(email, otherAddress());
    failTimes(9, attempt);
    now += delayOf(attempt) * 1000;
    attempt().succeeded();
    failTimes(5, attempt);
    expect(delayOf(attempt)).toBe(0);

    now += 60 * minute;
    failTimes(5, attempt);
    expect(delayOf(attempt)).toBe(0);
  });

  it('does not let strangers lock out an address that logged in before', () => {
    throttle.login(email, home).succeeded();
    failTimes(20, () => throttle.login(email, otherAddress()));

    expect(delayOf(() => throttle.login(email, otherAddress()))).toBe(60);
    expect(delayOf(() => throttle.login(email, home))).toBe(0);
  });

  it('still limits an address that logged in before', () => {
    throttle.login(email, home).succeeded();
    const attempt = () => throttle.login(email, home);
    failTimes(6, attempt);
    expect(delayOf(attempt)).toBe(1);
  });

  it('limits one address that tries many accounts', () => {
    let account = 0;
    const attempt = () => throttle.login(`${account++}@example.test`, home);
    failTimes(21, attempt);
    expect(delayOf(attempt)).toBe(1);
    expect(delayOf(() => throttle.login(email, otherAddress()))).toBe(0);
  });

  it('does not let an own account reset the limit of an address', () => {
    let account = 0;
    const guess = () => throttle.login(`${account++}@example.test`, home);
    failTimes(22, guess);
    now += delayOf(guess) * 1000;
    throttle.login('attacker@example.test', home).succeeded();
    guess();
    expect(delayOf(guess)).toBe(4);
  });

  it('counts a whole IPv6 /64 as one address', () => {
    let account = 0;
    const from = (ip: string) => () =>
      throttle.login(`${account++}@example.test`, ip);
    failTimes(21, from('2001:db8:0:1::1'));
    expect(delayOf(from('2001:db8:0:1:ffff::2'))).toBe(1);
    expect(delayOf(from('2001:db8:0:2::1'))).toBe(0);
  });

  it('limits registrations per address and password changes per user', () => {
    failTimes(21, () => throttle.registration(home));
    expect(delayOf(() => throttle.registration(home))).toBe(1);
    expect(delayOf(() => throttle.registration(otherAddress()))).toBe(0);

    failTimes(6, () => throttle.passwordChange(1));
    expect(delayOf(() => throttle.passwordChange(1))).toBe(1);
    expect(delayOf(() => throttle.passwordChange(2))).toBe(0);
  });

  it('keeps a bounded number of entries', () => {
    for (let i = 0; i < 30_000; i++) {
      throttle.login(`${i}@example.test`, otherAddress()).succeeded();
      throttle.registration(`10.${i >> 16}.${(i >> 8) & 255}.${i & 255}`);
    }
    expect(throttle.size).toBeLessThanOrEqual(20_000);
  });
});
