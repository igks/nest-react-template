import { describe, expect, it } from 'vitest';
import { rightAddress } from './dev-origin';

const appOrigin = 'http://127.0.0.1:8000';

describe('the address of the dev server', () => {
  it('leads from localhost to the address that the API accepts', () => {
    expect(rightAddress(appOrigin, 'localhost:8000', '/register?a=b')).toBe(
      'http://127.0.0.1:8000/register?a=b',
    );
  });

  it('leads the other way when APP_ORIGIN says localhost', () => {
    expect(rightAddress('http://localhost:8000', '127.0.0.1:8000', '/')).toBe(
      'http://localhost:8000/',
    );
  });

  it('never leads to another site', () => {
    expect(rightAddress(appOrigin, 'localhost:8000', '//evil.example/')).toBe(
      'http://127.0.0.1:8000//evil.example/',
    );
  });

  it.each([
    ['the right address', appOrigin, '127.0.0.1:8000'],
    ['another port', appOrigin, 'localhost:8001'],
    ['another host name', appOrigin, 'my-pc.example:8000'],
    [
      'an app that is opened elsewhere',
      'https://dev.example',
      'localhost:8000',
    ],
    ['a request without a host', appOrigin, undefined],
  ])('stays the same for %s', (_case, origin, host) => {
    expect(rightAddress(origin, host, '/')).toBeNull();
  });
});
