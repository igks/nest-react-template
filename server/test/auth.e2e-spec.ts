import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { jest } from '@jest/globals';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { verify } from '@node-rs/argon2';
import { decodeJwt, SignJWT } from 'jose';
import request from 'supertest';
import { DataSource, Like, type Repository } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { AppConfig } from '../src/config/app-config.js';
import { loadAppConfig } from '../src/config/load-config.js';
import { appName } from '../src/auth/context-words.js';
import { UnitOfWork } from '../src/database/unit-of-work.js';
import { ReplacedTokenEntity } from '../src/sessions/replaced-token.entity.js';
import { SessionEntity } from '../src/sessions/session.entity.js';
import { SessionsService } from '../src/sessions/sessions.service.js';
import { UserEntity } from '../src/users/user.entity.js';
import { UsersService } from '../src/users/users.service.js';
import { pageHeaders } from './support/page-headers.js';
import { type LogLine, startTestApp } from './support/test-app.js';

describe('/api/auth with MySQL', () => {
  const run = randomUUID();
  let count = 0;
  let app: NestExpressApplication;
  let logs: LogLine[];
  let users: Repository<UserEntity>;
  let sessions: Repository<SessionEntity>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    ({ app, logs } = await startTestApp(moduleRef));
    await app.get(DataSource).runMigrations();
    users = app.get(DataSource).getRepository(UserEntity);
    sessions = app.get(DataSource).getRepository(SessionEntity);
  });

  afterAll(async () => {
    await users?.delete({ email: Like(`%${run}%`) });
    await app?.close();
  });

  const newEmail = () => `user-${++count}.${run}@example.test`;

  const post = (path: string) =>
    request(app.getHttpServer())
      .post(`/api/auth/${path}`)
      .set(pageHeaders(app));

  const register = (body: object) => post('register').send(body);

  const login = (body: object) => post('login').send(body);

  const refresh = (token?: string) => {
    const call = post('refresh');
    return token === undefined ? call : call.set('Cookie', `refresh=${token}`);
  };

  const logout = (accessToken: string, token?: string) => {
    const call = post('logout').set('Authorization', `Bearer ${accessToken}`);
    return token === undefined ? call : call.set('Cookie', `refresh=${token}`);
  };

  const logoutAll = () => post('logout-all');

  const changePassword = (
    accessToken: string,
    body: object,
    token?: string,
  ) => {
    const call = post('change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send(body);
    return token === undefined ? call : call.set('Cookie', `refresh=${token}`);
  };

  const me = (accessToken?: string) => {
    const get = request(app.getHttpServer()).get('/api/auth/me');
    return accessToken === undefined
      ? get
      : get.set('Authorization', `Bearer ${accessToken}`);
  };

  async function newAccount() {
    const credentials = { email: newEmail(), password: randomUUID() };
    const response = await register(credentials).expect(201);
    const { id } = await users.findOneByOrFail({ email: credentials.email });
    return { ...credentials, id, accessToken: accessTokenOf(response) };
  }

  describe('register', () => {
    it('creates an account with a hashed password', async () => {
      const email = newEmail();
      const password = randomUUID();

      const response = await register({ email, password }).expect(201);

      const accessToken = accessTokenOf(response);
      const user = await users.findOneByOrFail({ email });
      expect(user.passwordHash).toMatch(/^\$argon2id\$/);
      expect(await verify(user.passwordHash, password)).toBe(true);
      const age = Date.now() - user.createdAt.getTime();
      expect(Math.abs(age)).toBeLessThan(60_000);
      expect(user.updatedAt).toEqual(user.createdAt);
      expect(user).toMatchObject({ createdBy: null, updatedBy: null });
      const logged = JSON.stringify(logs);
      expect(logged).not.toContain(email);
      expect(logged).not.toContain(password);
      expect(logged).not.toContain(accessToken);
      expect(decodeJwt(accessToken).sub).toBe(String(user.id));
    });

    it('logs the new user in', async () => {
      const email = newEmail();
      const response = await register({
        email,
        password: randomUUID(),
      }).expect(201);
      const { id: userId } = await users.findOneByOrFail({ email });
      const { tokenHash } = await sessions.findOneByOrFail({ userId });
      expect(tokenHash).toEqual(sha256(refreshToken(response)));
    });

    it('saves the account and its session in one transaction', async () => {
      const email = newEmail();
      const userId = await app.get(UnitOfWork).run(async () => {
        const id = await app.get(UsersService).create(email, 'no password');
        await app.get(SessionsService).start(id);
        expect(await users.countBy({ email })).toBe(0);
        expect(await sessions.countBy({ userId: id })).toBe(0);
        return id;
      });
      expect(await users.countBy({ email })).toBe(1);
      expect(await sessions.countBy({ userId })).toBe(1);
    });

    it('stores the email in lower case without spaces around it', async () => {
      const email = newEmail();
      await register({
        email: ` ${email.toUpperCase()} `,
        password: randomUUID(),
      }).expect(201);
      expect(await users.countBy({ email })).toBe(1);
    });

    it('refuses the same email in other letter case', async () => {
      const email = newEmail();
      await register({ email, password: randomUUID() }).expect(201);
      const { passwordHash } = await users.findOneByOrFail({ email });

      await register({
        email: email.toUpperCase(),
        password: randomUUID(),
      })
        .expect(409, {
          statusCode: 409,
          message: 'This email already has an account',
        })
        .expect(hasNoCookie);

      expect((await users.findOneByOrFail({ email })).passwordHash).toBe(
        passwordHash,
      );
    });

    it('creates one account when the same email registers twice at once', async () => {
      const email = newEmail();
      const responses = await Promise.all(
        [1, 2].map(() => register({ email, password: randomUUID() })),
      );
      expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
      expect(await users.countBy({ email })).toBe(1);
    });

    it('keeps emails apart that differ only in an accent', async () => {
      const name = newEmail();
      await register({ email: `rene.${name}`, password: randomUUID() }).expect(
        201,
      );
      await register({ email: `rené.${name}`, password: randomUUID() }).expect(
        201,
      );
    });

    it.each([
      ['12 characters', 'kvmwqzrtbnxy'],
      ['128 characters', 'kv'.repeat(64)],
      ['128 emoji', '🎉🦊'.repeat(64)],
      ['spaces and symbols', '  two  words \t"\'<>'],
    ])('accepts a password of %s', async (_case, password) => {
      const email = newEmail();
      await register({ email, password }).expect(201);
      const { passwordHash } = await users.findOneByOrFail({ email });
      expect(await verify(passwordHash, password)).toBe(true);
    });

    it.each([
      ['a password of 11 characters', { password: 'kvmwqzrtbnx' }],
      ['a password of 129 characters', { password: 'k'.repeat(129) }],
      ['a common password', { password: '123456789012' }],
      ['a common password in capitals', { password: 'QWERTY123456' }],
      ['the name of the app', { password: `my-${appName}-password` }],
      ['no password', { password: undefined }],
      ['a password that is not text', { password: 123456789012 }],
      ['no email', { email: undefined }],
      ['an invalid email', { email: `not-an-email-${run}` }],
      ['an email that is not text', { email: [`list.${run}@example.test`] }],
      ['an unknown field', { admin: true }],
    ])('refuses %s', async (_case, changes) => {
      const before = await users.countBy({ email: Like(`%${run}%`) });
      const body = { email: newEmail(), password: randomUUID(), ...changes };
      const response = await register(body).expect(400);
      expect(response.body).toMatchObject({ message: 'Validation failed' });
      expect(await users.countBy({ email: Like(`%${run}%`) })).toBe(before);
    });
  });

  describe('login', () => {
    it('starts a session and stores only the hash of its token', async () => {
      const { id: userId, email, password } = await newAccount();
      await sessions.delete({ userId });

      const response = await login({ email, password }).expect(200);

      expect(decodeJwt(accessTokenOf(response)).sub).toBe(String(userId));
      const token = refreshToken(response);
      expect(Buffer.from(token, 'base64url')).toHaveLength(32);
      const session = await sessions.findOneByOrFail({ userId });
      expect(session.tokenHash).toEqual(sha256(token));
      expect(session.tokenHash.toString('latin1')).not.toContain(token);
      const lifetime = session.expiresAt.getTime() - Date.now();
      expect(Math.abs(lifetime - 7 * day)).toBeLessThan(60_000);
    });

    it('gives each login its own session', async () => {
      const { id: userId, email, password } = await newAccount();
      const first = await login({ email, password }).expect(200);
      const second = await login({ email, password }).expect(200);
      expect(refreshToken(first)).not.toBe(refreshToken(second));
      expect(await sessions.countBy({ userId })).toBe(3);
    });

    it.each(['login', 'register'])(
      'ends the session that this browser had before a %s',
      async (path) => {
        const { email, password, id } = await newAccount();
        const old = refreshToken(await login({ email, password }).expect(200));
        const next =
          path === 'login'
            ? { email, password }
            : { email: newEmail(), password: randomUUID() };
        const before = await sessions.countBy({ userId: id });

        const response = await post(path)
          .set('Cookie', `refresh=${old}`)
          .send(next);

        expect(response.ok).toBe(true);
        expect(await sessions.countBy({ tokenHash: sha256(old) })).toBe(0);
        expect(await sessions.countBy({ userId: id })).toBe(
          path === 'login' ? before : before - 1,
        );
        await refresh(refreshToken(response)).expect(200);
      },
    );

    it('keeps the session of this browser when the login fails', async () => {
      const { email, password } = await newAccount();
      const old = refreshToken(await login({ email, password }).expect(200));
      await login({ email, password: randomUUID() })
        .set('Cookie', `refresh=${old}`)
        .expect(401);
      await refresh(old).expect(200);
    });

    it('ignores letter case and spaces around the email', async () => {
      const { email, password } = await newAccount();
      await login({ email: ` ${email.toUpperCase()} `, password }).expect(200);
    });

    it('gives the same answer for a wrong password and an unknown email', async () => {
      const { id: userId, email, password } = await newAccount();
      const failures = [
        { email, password: randomUUID() },
        { email, password: password.toUpperCase() },
        { email: newEmail(), password },
      ];
      for (const credentials of failures) {
        await login(credentials)
          .expect(401, {
            statusCode: 401,
            message: 'Wrong email or password',
          })
          .expect(hasNoCookie);
      }
      expect(await sessions.countBy({ userId })).toBe(1);
    });

    it('logs one line per login and per failure, without secrets', async () => {
      const { id: userId, email, password } = await newAccount();
      const wrongPassword = randomUUID();
      const unknownEmail = newEmail();
      const start = logs.length;

      const response = await login({ email, password }).expect(200);
      await login({ email, password: wrongPassword }).expect(401);
      await login({ email: unknownEmail, password }).expect(401);

      const lines = logs.slice(start);
      const events = lines.filter(({ context }) => context === 'Security');
      expect(events).toMatchObject([
        { level: 'info', data: { event: 'login', userId } },
        { level: 'warn', data: { event: 'login failed', userId } },
        { level: 'warn', data: { event: 'login failed' } },
      ]);
      expect(events[2]!.data).not.toHaveProperty('userId');
      const logged = JSON.stringify(lines);
      for (const secret of [
        email,
        unknownEmail,
        password,
        wrongPassword,
        refreshToken(response),
        accessTokenOf(response),
      ]) {
        expect(logged).not.toContain(secret);
      }
    });

    it.each([
      ['no email', { email: undefined }],
      ['an email that is not text', { email: { a: 1 } }],
      ['no password', { password: undefined }],
      ['a password that is not text', { password: ['a'] }],
      ['a password of 129 characters', { password: 'k'.repeat(129) }],
      ['an unknown field', { admin: true }],
    ])('refuses %s', async (_case, changes) => {
      const body = { email: newEmail(), password: randomUUID(), ...changes };
      const response = await login(body).expect(400).expect(hasNoCookie);
      expect(response.body).toMatchObject({ message: 'Validation failed' });
    });
  });

  describe('login limits', () => {
    const loginFrom = (ip: string, body: object) =>
      login(body).set('X-Forwarded-For', ip);

    const wrong = (email: string) => ({ email, password: randomUUID() });

    function expectLimited(response: request.Response): number {
      const seconds = Number(response.get('Retry-After'));
      expect(seconds).toBeGreaterThan(0);
      expect(response.status).toBe(429);
      expect(response.body).toEqual({
        statusCode: 429,
        message: `Too many login attempts. Try again in ${seconds} s`,
      });
      hasNoCookie(response);
      return seconds;
    }

    it('delays an account after 6 failures from several IPs, then lets it in', async () => {
      const { email, password } = await newAccount();
      for (let i = 1; i <= 6; i++) {
        await loginFrom(`198.51.100.${i}`, wrong(email)).expect(401);
      }

      const limited = await loginFrom('198.51.100.7', { email, password });

      const seconds = expectLimited(limited);
      await setTimeout(seconds * 1000);
      await loginFrom('198.51.100.7', { email, password }).expect(200);
      await loginFrom('198.51.100.7', wrong(email)).expect(401);
    });

    it('limits an unknown email in the same way', async () => {
      const email = newEmail();
      for (let i = 11; i <= 16; i++) {
        await loginFrom(`198.51.100.${i}`, wrong(email)).expect(401);
      }
      expectLimited(await loginFrom('198.51.100.17', wrong(email)));
    });

    it('limits one IP that tries many accounts, and no other IP', async () => {
      const { email, password } = await newAccount();
      const responses: request.Response[] = [];
      for (let i = 0; i < 22; i++) {
        responses.push(await loginFrom('203.0.113.9', wrong(newEmail())));
      }
      const limited = responses.filter(({ status }) => status === 429);
      expect(responses.slice(0, 20).map(({ status }) => status)).toEqual(
        Array(20).fill(401),
      );
      expect(limited.length).toBeGreaterThan(0);
      expectLimited(limited[0]!);
      await loginFrom('203.0.113.10', { email, password }).expect(200);
    });

    it('logs a refused attempt without the email or password', async () => {
      const credentials = wrong(newEmail());
      for (let i = 21; i <= 26; i++) {
        await loginFrom(`198.51.100.${i}`, credentials).expect(401);
      }
      const start = logs.length;

      expectLimited(await loginFrom('198.51.100.27', credentials));

      const lines = logs.slice(start);
      const events = lines.filter(({ context }) => context === 'Security');
      expect(events).toMatchObject([
        { level: 'warn', data: { event: 'login limited' } },
      ]);
      const logged = JSON.stringify(lines);
      expect(logged).not.toContain(credentials.email);
      expect(logged).not.toContain(credentials.password);
    });
  });

  describe('refresh', () => {
    const refused = { statusCode: 401, message: 'Login required' };

    async function newSession() {
      const { id: userId, email, password } = await newAccount();
      await sessions.delete({ userId });
      const response = await login({ email, password }).expect(200);
      const { id } = await sessions.findOneByOrFail({ userId });
      return { id, userId, email, password, token: refreshToken(response) };
    }

    async function letDaysPass(id: number, days: number) {
      const { createdAt, expiresAt } = await sessions.findOneByOrFail({ id });
      await sessions.update(id, {
        createdAt: new Date(createdAt.getTime() - days * day),
        expiresAt: new Date(expiresAt.getTime() - days * day),
      });
    }

    it('replaces the token and keeps the session', async () => {
      const { id, userId, token } = await newSession();
      await letDaysPass(id, 2);

      const response = await refresh(token).expect(200);

      expect(decodeJwt(accessTokenOf(response)).sub).toBe(String(userId));
      expect(cookieParts(response)).toEqual([
        expect.stringMatching(/^refresh=[\w-]{43}$/),
        'Path=/api/auth',
        expect.stringMatching(/^Expires=/),
        'HttpOnly',
        'SameSite=Strict',
      ]);
      const next = refreshToken(response);
      expect(next).not.toBe(token);
      expect(await sessions.countBy({ userId })).toBe(1);
      const session = await sessions.findOneByOrFail({ id });
      expect(session.tokenHash).toEqual(sha256(next));
      const lifetime = session.expiresAt.getTime() - Date.now();
      expect(Math.abs(lifetime - 7 * day)).toBeLessThan(60_000);
      await refresh(next).expect(200);
    });

    it('ends the whole session when an old token is used again', async () => {
      const { id, email, password, token: first } = await newSession();
      const other = refreshToken(await login({ email, password }).expect(200));
      const second = refreshToken(await refresh(first).expect(200));
      const third = refreshToken(await refresh(second).expect(200));

      await refresh(first).expect(401, refused).expect(hasNoCookie);

      expect(await sessions.countBy({ id })).toBe(0);
      await refresh(third).expect(401, refused);
      await refresh(other).expect(200);
    });

    it('logs the reuse of a token once, without the token', async () => {
      const { userId, token } = await newSession();
      const next = refreshToken(await refresh(token).expect(200));
      const start = logs.length;

      await refresh(token).expect(401);
      await refresh(token).expect(401);

      const lines = logs.slice(start);
      expect(lines.filter(({ context }) => context === 'Security')).toEqual([
        expect.objectContaining({
          level: 'warn',
          data: { event: 'refresh token reused', userId },
        }),
      ]);
      const logged = JSON.stringify(lines);
      expect(logged).not.toContain(token);
      expect(logged).not.toContain(next);
    });

    it('lets one of two refreshes at once succeed, then ends the session', async () => {
      const { id, token } = await newSession();
      const responses = await Promise.all([refresh(token), refresh(token)]);
      expect(responses.map(({ status }) => status).sort()).toEqual([200, 401]);
      expect(await sessions.countBy({ id })).toBe(0);
      const winner = responses.find(({ status }) => status === 200)!;
      await refresh(refreshToken(winner)).expect(401, refused);
    });

    it('refuses a session that was idle for 7 days', async () => {
      const { id, token } = await newSession();
      await letDaysPass(id, 6.9);
      const next = refreshToken(await refresh(token).expect(200));
      await letDaysPass(id, 7);
      await refresh(next).expect(401, refused).expect(hasNoCookie);
    });

    it('refuses a session after 30 days, however often it was used', async () => {
      const session = await newSession();
      let { token } = session;
      for (let used = 0; used < 4; used++) {
        await letDaysPass(session.id, 6);
        token = refreshToken(await refresh(token).expect(200));
      }
      await letDaysPass(session.id, 5.9);
      token = refreshToken(await refresh(token).expect(200));
      await letDaysPass(session.id, 0.1);
      await refresh(token).expect(401, refused).expect(hasNoCookie);
    });

    it('removes only expired sessions, with their replaced tokens', async () => {
      const replacedTokens = app
        .get(DataSource)
        .getRepository(ReplacedTokenEntity);
      const expired = await newSession();
      const active = await newSession();
      await refresh(expired.token).expect(200);
      const next = refreshToken(await refresh(active.token).expect(200));
      await letDaysPass(expired.id, 7);
      await letDaysPass(active.id, 6.9);

      await app
        .get(SchedulerRegistry)
        .getCronJob('session-cleanup')
        .fireOnTick();

      expect(await sessions.countBy({ id: expired.id })).toBe(0);
      expect(await replacedTokens.countBy({ sessionId: expired.id })).toBe(0);
      expect(await sessions.countBy({ id: active.id })).toBe(1);
      expect(await replacedTokens.countBy({ sessionId: active.id })).toBe(1);
      await refresh(next).expect(200);
    });

    it.each([
      ['no cookie', undefined],
      ['an empty cookie', ''],
      ['an unknown token', 'A'.repeat(43)],
      ['a malformed token', '%E0%A4%A'],
    ])('refuses %s', async (_case, token) => {
      await refresh(token).expect(401, refused).expect(hasNoCookie);
    });
  });

  describe('me', () => {
    const refused = { statusCode: 401, message: 'Login required' };

    it('returns the logged-in user and nothing secret', async () => {
      await newAccount();
      const { id, email, accessToken } = await newAccount();
      const { createdAt } = await users.findOneByOrFail({ id });
      const response = await me(accessToken).expect(200, {
        id,
        email,
        createdAt: createdAt.toISOString(),
      });
      expect(response.get('Cache-Control')).toBe('no-store');
    });

    it('accepts the token of a login and of a refresh', async () => {
      const { id, email, password } = await newAccount();
      const loggedIn = await login({ email, password }).expect(200);
      const refreshed = await refresh(refreshToken(loggedIn)).expect(200);
      for (const response of [loggedIn, refreshed]) {
        const { body } = await me(accessTokenOf(response)).expect(200);
        expect(body).toMatchObject({ id });
      }
    });

    it('refuses a missing, changed, expired or forged token', async () => {
      const { id, accessToken } = await newAccount();
      const { appOrigin, accessTokenKeys } = app.get(AppConfig);
      const sign = (expiresIn: string, key: Uint8Array) =>
        new SignJWT()
          .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
          .setSubject(String(id))
          .setIssuer(appOrigin)
          .setAudience(appOrigin)
          .setIssuedAt()
          .setExpirationTime(expiresIn)
          .sign(key);
      await me(await sign('10m', accessTokenKeys[0]!)).expect(200);

      const [header, payload, signature] = accessToken.split('.');
      const changed = signature!.startsWith('A') ? 'B' : 'A';
      const none = Buffer.from('{"alg":"none","typ":"at+jwt"}').toString(
        'base64url',
      );
      for (const token of [
        undefined,
        '',
        `${none}.${payload}.`,
        `${none}.${payload}.${signature}`,
        `${header}.${payload}.${changed}${signature!.slice(1)}`,
        await sign('-1s', accessTokenKeys[0]!),
        await sign('10m', randomBytes(32)),
      ]) {
        await me(token).expect(401, refused);
      }
    });

    it('refuses the session cookie and other schemes', async () => {
      const { email, password, accessToken } = await newAccount();
      const token = refreshToken(await login({ email, password }).expect(200));
      await me().set('Cookie', `refresh=${token}`).expect(401, refused);
      await me()
        .set('Authorization', `Basic ${accessToken}`)
        .expect(401, refused);
      await me().set('Authorization', accessToken).expect(401, refused);
    });

    it('refuses the token of a deleted account', async () => {
      const { id, accessToken } = await newAccount();
      await users.delete({ id });
      await me(accessToken).expect(401, refused);
    });
  });

  it('logs registration, logout and logout everywhere, without secrets', async () => {
    const start = logs.length;
    const { id: userId, email, password, accessToken } = await newAccount();
    const response = await login({ email, password }).expect(200);
    await logout(accessToken, refreshToken(response)).expect(204);
    await logoutAll().set('Authorization', `Bearer ${accessToken}`).expect(204);

    const lines = logs.slice(start);
    expect(
      lines
        .filter(({ context }) => context === 'Security')
        .map(({ data }) => data),
    ).toEqual([
      { event: 'registered', userId },
      { event: 'login', userId },
      { event: 'logout', userId },
      { event: 'logout everywhere', userId },
    ]);
    const logged = JSON.stringify(lines);
    for (const secret of [email, password, refreshToken(response)]) {
      expect(logged).not.toContain(secret);
    }
  });

  describe('logout', () => {
    it('ends this session only and clears the cookie', async () => {
      const { email, password, accessToken } = await newAccount();
      const first = refreshToken(await login({ email, password }).expect(200));
      const second = refreshToken(await login({ email, password }).expect(200));

      await logout(accessToken, first).expect(204).expect(clearsCookie);

      await refresh(first).expect(401);
      await refresh(second).expect(200);
    });

    it('ends the session when its token was already replaced', async () => {
      const { id: userId, email, password, accessToken } = await newAccount();
      const old = refreshToken(await login({ email, password }).expect(200));
      const next = refreshToken(await refresh(old).expect(200));
      const start = logs.length;

      await logout(accessToken, old).expect(204).expect(clearsCookie);

      await refresh(next).expect(401);
      const events = logs
        .slice(start)
        .filter(({ context }) => context === 'Security');
      expect(events).toMatchObject([
        { level: 'warn', data: { event: 'refresh token reused', userId } },
        { level: 'info', data: { event: 'logout', userId } },
      ]);
    });

    it.each([
      ['no cookie', undefined],
      ['an unknown token', 'A'.repeat(43)],
    ])('succeeds with %s', async (_case, token) => {
      const { accessToken } = await newAccount();
      await logout(accessToken, token).expect(204).expect(clearsCookie);
    });

    it('needs an access token, not just the cookie', async () => {
      const { email, password } = await newAccount();
      const token = refreshToken(await login({ email, password }).expect(200));

      await post('logout')
        .set('Cookie', `refresh=${token}`)
        .expect(401, { statusCode: 401, message: 'Login required' })
        .expect(hasNoCookie);

      await refresh(token).expect(200);
    });
  });

  describe('logout-all', () => {
    it("ends all sessions of the user, but not another user's", async () => {
      const { id: userId, email, password, accessToken } = await newAccount();
      const other = await newAccount();
      const otherToken = refreshToken(
        await login({ email: other.email, password: other.password }),
      );
      const first = refreshToken(await login({ email, password }).expect(200));
      const second = refreshToken(await login({ email, password }).expect(200));

      await logoutAll()
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(204)
        .expect(clearsCookie);

      expect(await sessions.countBy({ userId })).toBe(0);
      await refresh(first).expect(401);
      await refresh(second).expect(401);
      await refresh(otherToken).expect(200);
    });

    it('needs an access token, not just the cookie', async () => {
      const { email, password } = await newAccount();
      const token = refreshToken(await login({ email, password }).expect(200));

      await logoutAll()
        .set('Cookie', `refresh=${token}`)
        .expect(401, { statusCode: 401, message: 'Login required' })
        .expect(hasNoCookie);

      await refresh(token).expect(200);
    });
  });

  describe('change-password', () => {
    async function newLogin() {
      const account = await newAccount();
      const { email, password: currentPassword } = account;
      const response = await login({ email, password: currentPassword });
      const token = refreshToken(response);
      return { ...account, currentPassword, token };
    }

    it('replaces the password and ends all other sessions of the user', async () => {
      const { id, email, currentPassword, accessToken, token } =
        await newLogin();
      const second = refreshToken(
        await login({ email, password: currentPassword }).expect(200),
      );
      const other = await newLogin();
      const newPassword = randomUUID();

      const body = { currentPassword, newPassword };
      await changePassword(accessToken, body, token)
        .expect(204, '')
        .expect(hasNoCookie);

      await refresh(second).expect(401);
      await refresh(token).expect(200);
      expect(await sessions.countBy({ userId: id })).toBe(1);
      await refresh(other.token).expect(200);
      await login({ email, password: currentPassword }).expect(401);
      await login({ email, password: newPassword }).expect(200);
      await login({
        email: other.email,
        password: other.currentPassword,
      }).expect(200);
      const user = await users.findOneByOrFail({ id });
      expect(user.passwordHash).toMatch(/^\$argon2id\$/);
      expect(user.updatedBy).toBe(id);
      expect(user.updatedAt.getTime()).toBeGreaterThan(
        user.createdAt.getTime(),
      );
    });

    it('refuses the current password as the new one', async () => {
      const { currentPassword, accessToken, token } = await newLogin();
      const body = { currentPassword, newPassword: currentPassword };
      await changePassword(accessToken, body, token).expect(400, {
        statusCode: 400,
        message: 'Validation failed',
        details: ['newPassword must differ from the current password'],
      });
    });

    it('refuses a wrong current password and changes nothing', async () => {
      const { id, email, currentPassword, accessToken, token } =
        await newLogin();
      const newPassword = randomUUID();

      await changePassword(
        accessToken,
        { currentPassword: randomUUID(), newPassword },
        token,
      ).expect(403, {
        statusCode: 403,
        message: 'The current password is wrong',
      });

      expect(await sessions.countBy({ userId: id })).toBe(2);
      await login({ email, password: newPassword }).expect(401);
      await login({ email, password: currentPassword }).expect(200);
    });

    it.each([
      ['a new password of 11 characters', { newPassword: 'kvmwqzrtbnx' }],
      ['a new password of 129 characters', { newPassword: 'k'.repeat(129) }],
      ['a common new password', { newPassword: '123456789012' }],
      ['no new password', { newPassword: undefined }],
      ['no current password', { currentPassword: undefined }],
      ['a current password that is not text', { currentPassword: ['a'] }],
      ['a user ID', { userId: 1 }],
    ])('refuses %s', async (_case, changes) => {
      const { id, currentPassword, accessToken, token } = await newLogin();
      const before = await users.findOneByOrFail({ id });
      const body = { currentPassword, newPassword: randomUUID(), ...changes };

      const response = await changePassword(accessToken, body, token).expect(
        400,
      );

      expect(response.body).toMatchObject({ message: 'Validation failed' });
      expect(await users.findOneByOrFail({ id })).toEqual(before);
      expect(await sessions.countBy({ userId: id })).toBe(2);
    });

    it('needs an access token, not just the cookie', async () => {
      const { email, currentPassword, token } = await newLogin();
      await post('change-password')
        .set('Cookie', `refresh=${token}`)
        .send({ currentPassword, newPassword: randomUUID() })
        .expect(401, { statusCode: 401, message: 'Login required' });
      await login({ email, password: currentPassword }).expect(200);
    });

    it("ends every session without a cookie or with another user's", async () => {
      const other = await newLogin();
      for (const token of [undefined, other.token]) {
        const { id, currentPassword, accessToken } = await newLogin();
        const body = { currentPassword, newPassword: randomUUID() };
        await changePassword(accessToken, body, token).expect(204);
        expect(await sessions.countBy({ userId: id })).toBe(0);
      }
      await refresh(other.token).expect(200);
    });

    it('keeps the old password when the sessions cannot be ended', async () => {
      const { id, currentPassword, accessToken, token } = await newLogin();
      const { passwordHash } = await users.findOneByOrFail({ id });
      const failure = jest
        .spyOn(app.get(SessionsService), 'endOthers')
        .mockRejectedValue(new Error('No database'));
      try {
        const body = { currentPassword, newPassword: randomUUID() };
        await changePassword(accessToken, body, token).expect(500);
      } finally {
        failure.mockRestore();
      }
      const user = await users.findOneByOrFail({ id });
      expect(user.passwordHash).toBe(passwordHash);
    });

    it('logs the change and the failure, without secrets', async () => {
      const { id: userId, currentPassword, ...session } = await newLogin();
      const { email, accessToken, token } = session;
      const [wrongPassword, newPassword] = [randomUUID(), randomUUID()];
      const start = logs.length;

      await changePassword(
        accessToken,
        { currentPassword: wrongPassword, newPassword },
        token,
      ).expect(403);
      await changePassword(
        accessToken,
        { currentPassword, newPassword },
        token,
      ).expect(204);

      const lines = logs.slice(start);
      const events = lines.filter(({ context }) => context === 'Security');
      expect(events).toMatchObject([
        { level: 'warn', data: { event: 'password change failed', userId } },
        { level: 'info', data: { event: 'password changed', userId } },
      ]);
      const logged = JSON.stringify(lines);
      for (const secret of [
        email,
        currentPassword,
        wrongPassword,
        newPassword,
        accessToken,
        token,
      ]) {
        expect(logged).not.toContain(secret);
      }
    });
  });

  describe('session cookie', () => {
    it('has its own name and no Secure on a local http page', async () => {
      const { email, password } = await newAccount();
      const response = await login({ email, password }).expect(200);
      expect(cookieParts(response)).toEqual([
        expect.stringMatching(/^refresh=[\w-]{43}$/),
        'Path=/api/auth',
        expect.stringMatching(/^Expires=/),
        'HttpOnly',
        'SameSite=Strict',
      ]);
    });

    it('is Secure in production', async () => {
      const { email, password } = await newAccount();
      const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(AppConfig)
        .useValue({
          ...loadAppConfig(),
          nodeEnv: 'production',
          appOrigin: 'https://app.example',
        })
        .compile();
      const production = await startTestApp(moduleRef, 'production');
      try {
        const response = await request(production.app.getHttpServer())
          .post('/api/auth/login')
          .set(pageHeaders(production.app))
          .send({ email, password })
          .expect(200);
        expect(cookieParts(response)).toEqual([
          expect.stringMatching(/^__Secure-refresh=[\w-]{43}$/),
          'Path=/api/auth',
          expect.stringMatching(/^Expires=/),
          'HttpOnly',
          'Secure',
          'SameSite=Strict',
        ]);
        const loggedOut = await request(production.app.getHttpServer())
          .post('/api/auth/logout')
          .set(pageHeaders(production.app))
          .set('Authorization', `Bearer ${accessTokenOf(response)}`)
          .set('Cookie', cookieParts(response)[0]!)
          .expect(204);
        expect(cookieParts(loggedOut)).toEqual([
          '__Secure-refresh=',
          'Path=/api/auth',
          'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
          'HttpOnly',
          'Secure',
          'SameSite=Strict',
        ]);
      } finally {
        await production.app.close();
      }
    });
  });
});

const day = 24 * 60 * 60 * 1000;

function sha256(text: string): Buffer {
  return createHash('sha256').update(text).digest();
}

function cookieParts(response: request.Response): string[] {
  const cookies = response.get('Set-Cookie') ?? [];
  expect(cookies).toHaveLength(1);
  return cookies[0]!.split('; ');
}

function refreshToken(response: request.Response): string {
  return cookieParts(response)[0]!.split('=')[1]!;
}

function accessTokenOf(response: request.Response): string {
  expect(response.body).toEqual({
    accessToken: expect.any(String),
    mustChangePassword: false,
  });
  expect(response.get('Cache-Control')).toBe('no-store');
  return response.body.accessToken;
}

function clearsCookie(response: request.Response): void {
  expect(cookieParts(response)).toEqual([
    'refresh=',
    'Path=/api/auth',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'HttpOnly',
    'SameSite=Strict',
  ]);
}

function hasNoCookie(response: request.Response): void {
  expect(response.get('Set-Cookie')).toBeUndefined();
}
