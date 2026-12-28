import { randomBytes } from 'node:crypto';
import { decodeJwt, decodeProtectedHeader, SignJWT, UnsecuredJWT } from 'jose';
import type { AppConfig } from '../config/app-config.js';
import { AccessTokens } from './access-tokens.js';

const appOrigin = 'https://app.example';
const key = randomBytes(32);
const previousKey = randomBytes(32);

const tokensWith = (...accessTokenKeys: Uint8Array[]) =>
  new AccessTokens({ appOrigin, accessTokenKeys } as AppConfig);

const user7 = { userId: 7, mustChangePassword: false };

describe('access tokens', () => {
  const tokens = tokensWith(key, previousKey);

  it('names the user by ID only, for 10 minutes', async () => {
    const token = await tokens.issue(7);

    expect(await tokens.verify(token)).toEqual(user7);
    const { iat, exp, ...claims } = decodeJwt(token);
    expect(claims).toEqual({ iss: appOrigin, aud: appOrigin, sub: '7' });
    expect(exp! - iat!).toBe(600);
    expect(decodeProtectedHeader(token)).toEqual({
      alg: 'HS256',
      typ: 'at+jwt',
    });
  });

  it('says when the password has to be changed', async () => {
    const token = await tokens.issue(7, true);
    expect(await tokens.verify(token)).toEqual({
      userId: 7,
      mustChangePassword: true,
    });
  });

  it('accepts the previous key but signs with the current one', async () => {
    const old = await tokensWith(previousKey).issue(7);
    expect(await tokens.verify(old)).toEqual(user7);
    const fresh = await tokens.issue(7);
    expect(await tokensWith(key).verify(fresh)).toEqual(user7);
    expect(await tokensWith(previousKey).verify(fresh)).toBeUndefined();
  });

  describe('refuses', () => {
    const now = Math.floor(Date.now() / 1000);
    const claims = {
      iss: appOrigin,
      aud: appOrigin,
      sub: '7',
      iat: now,
      exp: now + 600,
    };
    const sign = (changes: object, header: object = {}, signingKey = key) =>
      new SignJWT({ ...claims, ...changes })
        .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt', ...header })
        .sign(signingKey);

    it('nothing when the claims are right', async () => {
      expect(await tokens.verify(await sign({}))).toEqual(user7);
    });

    it.each([
      ['an expired token', { exp: now - 1 }],
      ['a token that never expires', { exp: undefined }],
      ['another issuer', { iss: 'https://other.example' }],
      ['no issuer', { iss: undefined }],
      ['another audience', { aud: 'https://other.example' }],
      ['no audience', { aud: undefined }],
      ['no user', { sub: undefined }],
      ['an empty user', { sub: '' }],
      ['a user that is not a number', { sub: 'admin' }],
    ])('%s', async (_case, changes) => {
      expect(await tokens.verify(await sign(changes))).toBeUndefined();
    });

    it('an expired token signed with the previous key', async () => {
      const token = await sign({ exp: now - 1 }, {}, previousKey);
      expect(await tokens.verify(token)).toBeUndefined();
    });

    it('another key, algorithm or type', async () => {
      const longKey = randomBytes(64);
      expect(
        await tokens.verify(await sign({}, {}, randomBytes(32))),
      ).toBeUndefined();
      expect(
        await tokensWith(longKey).verify(
          await sign({}, { alg: 'HS512' }, longKey),
        ),
      ).toBeUndefined();
      expect(
        await tokens.verify(await sign({}, { typ: 'JWT' })),
      ).toBeUndefined();
    });

    it('a changed payload and "alg": "none"', async () => {
      const [header, , signature] = (await tokens.issue(7)).split('.');
      const payload = Buffer.from(
        JSON.stringify({ ...claims, sub: '8' }),
      ).toString('base64url');
      const unsigned = new UnsecuredJWT(claims).encode();
      const none = Buffer.from('{"alg":"none","typ":"at+jwt"}').toString(
        'base64url',
      );
      for (const token of [
        `${header}.${payload}.${signature}`,
        unsigned,
        `${unsigned}${signature}`,
        `${none}.${payload}.`,
        '',
        'abc',
      ]) {
        expect(await tokens.verify(token)).toBeUndefined();
      }
    });
  });
});
