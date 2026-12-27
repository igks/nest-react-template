import type { ExecutionContext } from '@nestjs/common';
import type { AppConfig } from '../config/app-config.js';
import { SameOriginGuard } from './same-origin.js';

describe('SameOriginGuard', () => {
  const origin = 'https://app.example';
  const guard = new SameOriginGuard({ appOrigin: origin } as AppConfig);

  const check = (headers: Record<string, string>) =>
    guard.canActivate({
      switchToHttp: () => ({ getRequest: () => ({ headers }) }),
    } as ExecutionContext);

  it('accepts the page itself', () => {
    expect(check({ origin, 'x-csrf': '1' })).toBe(true);
  });

  it.each([
    ['no origin', { 'x-csrf': '1' }],
    ['the origin "null"', { origin: 'null', 'x-csrf': '1' }],
    ['another origin', { origin: 'https://evil.example', 'x-csrf': '1' }],
    ['a longer host', { origin: `${origin}.evil.example`, 'x-csrf': '1' }],
    ['a subdomain', { origin: 'https://a.app.example', 'x-csrf': '1' }],
    ['another scheme', { origin: 'http://app.example', 'x-csrf': '1' }],
    ['another port', { origin: `${origin}:8443`, 'x-csrf': '1' }],
    ['no custom header', { origin }],
    ['another value of the custom header', { origin, 'x-csrf': '0' }],
    ['a referer in place of the origin', { referer: origin, 'x-csrf': '1' }],
  ])('refuses %s', (_case, headers: Record<string, string>) => {
    expect(() => check(headers)).toThrow('Request from another site');
  });
});
