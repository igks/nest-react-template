import { randomBytes } from 'node:crypto';
import { decodeJwt, decodeProtectedHeader, SignJWT, UnsecuredJWT } from 'jose';
import type { AppConfig } from '../config/app-config.js';
import { AccessTokens } from './access-tokens.js';

const appOrigin = 'https://app.example';
const key = randomBytes(32);
const previousKey = randomBytes(32);
const login = { userId: 7, sessionId: 'some-session' };

const tokensWith = (...accessTokenKeys: Uint8Array[]) =>
  new AccessTokens({ appOrigin, accessTokenKeys } as AppConfig);

describe('access tokens', () => {
  const tokens = tokensWith(key, previousKey);

  it('identifies the user and session, and nothing else', async () => {
    const token = await tokens.issue(login);
    expect(await tokens.verify(token)).toEqual(login);

    const { iat, exp, ...claims } = decodeJwt(token);
    expect(claims).toEqual({
      iss: appOrigin,
      aud: appOrigin,
      sub: '7',
      sid: 'some-session',
    });
    expect(exp! - iat!).toBe(600);
    expect(decodeProtectedHeader(token)).toEqual({
      alg: 'HS256',
      typ: 'at+jwt',
    });
  });

  it('accepts the previous key but signs with the current one', async () => {
    const old = await tokensWith(previousKey).issue(login);
    expect(await tokens.verify(old)).toEqual(login);
    const fresh = await tokens.issue(login);
    expect(await tokensWith(previousKey).verify(fresh)).toBeUndefined();
  });

  describe('refuses', () => {
    const now = Math.floor(Date.now() / 1000);
    const claims = {
      iss: appOrigin,
      aud: appOrigin,
      sub: '7',
      sid: 'some-session',
      iat: now,
      exp: now + 600,
    };
    const sign = (changes: object, header: object = {}, signingKey = key) =>
      new SignJWT({ ...claims, ...changes })
        .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt', ...header })
        .sign(signingKey);

    it('nothing when the claims are right', async () => {
      expect(await tokens.verify(await sign({}))).toEqual(login);
    });

    it.each([
      ['an expired token', { exp: now - 1 }],
      ['a token that never expires', { exp: undefined }],
      ['another issuer', { iss: 'https://other.example' }],
      ['another audience', { aud: 'https://other.example' }],
      ['no audience', { aud: undefined }],
      ['no user', { sub: undefined }],
      ['a user that is not a number', { sub: 'admin' }],
      ['no session', { sid: undefined }],
    ])('%s', async (_case, changes) => {
      expect(await tokens.verify(await sign(changes))).toBeUndefined();
    });

    it('another key, algorithm or type', async () => {
      for (const token of [
        await sign({}, {}, randomBytes(32)),
        await sign({}, { alg: 'HS512' }, randomBytes(64)),
        await sign({}, { typ: 'JWT' }),
      ]) {
        expect(await tokens.verify(token)).toBeUndefined();
      }
    });

    it('a changed payload and "alg": "none"', async () => {
      const [header, , signature] = (await tokens.issue(login)).split('.');
      const payload = Buffer.from(
        JSON.stringify({ ...claims, sub: '8' }),
      ).toString('base64url');
      const unsigned = new UnsecuredJWT(claims).encode();
      for (const token of [
        `${header}.${payload}.${signature}`,
        unsigned,
        `${unsigned}${signature}`,
        '',
        'abc',
      ]) {
        expect(await tokens.verify(token)).toBeUndefined();
      }
    });
  });
});
