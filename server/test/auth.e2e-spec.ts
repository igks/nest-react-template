import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Response } from 'supertest';
import { startE2eApp } from './support/e2e-app.js';
import type { LogLine } from './support/test-app.js';
import { type Browser, randomIp, TestUsers } from './support/test-users.js';

describe('/api/auth with MySQL', () => {
  let app: NestExpressApplication;
  let logs: LogLine[];
  const users = new TestUsers(() => app);

  beforeAll(async () => {
    ({ app, logs } = await startE2eApp());
  });

  beforeEach(() => {
    logs.length = 0;
  });

  afterAll(async () => {
    await users.remove();
    await app?.close();
  });

  const events = () =>
    logs
      .filter(({ context }) => context === 'Security')
      .map(({ data }) => data as Record<string, unknown>);

  const login = (browser: Browser, email: string, password: string) =>
    browser.post('/api/auth/login').send({ email, password });

  const me = (browser: Browser, accessToken: string) =>
    browser.get('/api/auth/me').set('Authorization', `Bearer ${accessToken}`);

  const refresh = (browser: Browser) => browser.post('/api/auth/refresh');

  const cookieOf = (response: Response) =>
    response.get('Set-Cookie')?.[0]?.split(';')[0] ?? '';

  describe('register', () => {
    it('creates the account and logs the user in', async () => {
      const { browser, email, accessToken } = await users.register();
      const response = await me(browser, accessToken).expect(200);
      expect(response.body).toEqual({
        id: expect.any(Number),
        email,
        createdAt: expect.any(String),
      });
      await refresh(browser).expect(200);
      expect(events()).toContainEqual({
        event: 'registered',
        userId: response.body.id,
        ip: expect.any(String),
      });
    });

    it('refuses an email that has an account', async () => {
      const { email } = await users.register();
      await users
        .browser()
        .post('/api/auth/register')
        .send({ email: email.toUpperCase(), password: randomUUID() })
        .expect(409);
    });

    it.each([
      ['no email', { email: undefined }],
      ['an invalid email', { email: 'not-an-email' }],
      ['a short password', { password: 'short' }],
      ['a common password', { password: 'qwerty123456' }],
      ['an extra field', { admin: true }],
    ])('refuses %s', async (_case, changes) => {
      const body = { email: users.newEmail(), password: randomUUID() };
      const response = await users
        .browser()
        .post('/api/auth/register')
        .send({ ...body, ...changes })
        .expect(400);
      expect(response.get('Set-Cookie')).toBeUndefined();
    });

    it('slows down many registrations from one address', async () => {
      const browser = users.browser();
      const attempt = () =>
        browser.post('/api/auth/register').send({
          email: users.newEmail(),
          password: randomUUID(),
        });
      const results = await Promise.all(Array.from({ length: 25 }, attempt));
      const limited = results.filter(({ status }) => status === 429);
      expect(limited.length).toBeGreaterThan(0);
      expect(Number(limited[0]!.get('Retry-After'))).toBeGreaterThan(0);
    });
  });

  describe('login', () => {
    it('accepts the right password, with the email in any case', async () => {
      const { email, password } = await users.register();
      const browser = users.browser();
      const response = await login(
        browser,
        ` ${email.toUpperCase()} `,
        password,
      ).expect(200);
      expect(response.body).toEqual({ accessToken: expect.any(String) });
      expect(response.get('Set-Cookie')).toEqual([
        expect.stringMatching(
          /^refresh=[^;]+; Path=\/api\/auth; Expires=[^;]+; HttpOnly; SameSite=Strict$/,
        ),
      ]);
      await me(browser, response.body.accessToken).expect(200);
    });

    it('gives one answer for a wrong password and an unknown email', async () => {
      const { email, password } = await users.register();
      const wrong = { statusCode: 401, message: 'Wrong email or password' };
      const unknownEmail = users.newEmail();
      await login(users.browser(), email, randomUUID()).expect(401, wrong);
      await login(users.browser(), unknownEmail, password).expect(401, wrong);

      expect(events().slice(-2)).toEqual([
        {
          event: 'login failed',
          userId: expect.any(Number),
          ip: expect.any(String),
        },
        { event: 'login failed', ip: expect.any(String) },
      ]);
      expect(JSON.stringify(logs)).not.toContain(unknownEmail);
      expect(JSON.stringify(logs)).not.toContain(password);
    });

    it('slows down guesses for one account from many addresses', async () => {
      const known = users.browser();
      const { email, password } = await users.register(known);
      await login(known, email, password).expect(200);
      const guesses = await Promise.all(
        Array.from({ length: 12 }, () =>
          login(users.browser(), email, randomUUID()),
        ),
      );
      const limited = guesses.filter(({ status }) => status === 429);
      expect(limited.length).toBeGreaterThan(0);
      expect(Number(limited[0]!.get('Retry-After'))).toBeGreaterThan(0);

      await login(known, email, password).expect(200);
    });

    it('answers a limited unknown email the same way', async () => {
      const email = users.newEmail();
      const guesses = await Promise.all(
        Array.from({ length: 12 }, () =>
          login(users.browser(), email, randomUUID()),
        ),
      );
      expect(guesses.some(({ status }) => status === 429)).toBe(true);
    });

    it('ends the session it replaces in the same browser', async () => {
      const { browser, email, password } = await users.register();
      const old = cookieOf(await refresh(browser).expect(200));
      await login(browser, email, password).expect(200);
      await refresh(users.browser()).set('Cookie', old).expect(401);
      await refresh(browser).expect(200);
    });
  });

  describe('refresh', () => {
    it('gives a new access token and replaces the cookie', async () => {
      const { browser } = await users.register();
      const first = await refresh(browser).expect(200);
      const second = await refresh(browser).expect(200);
      expect(cookieOf(second)).not.toBe(cookieOf(first));
      await me(browser, second.body.accessToken).expect(200);
      expect(second.get('Cache-Control')).toBe('no-store');
    });

    it('ends the whole session when an old token is used again', async () => {
      const { browser } = await users.register();
      const old = cookieOf(await refresh(browser).expect(200));
      await refresh(browser).expect(200);

      const thief = await refresh(users.browser())
        .set('Cookie', old)
        .expect(401);
      expect(cookieOf(thief)).toBe('refresh=');
      await refresh(browser).expect(401);
      expect(events()).toContainEqual({
        event: 'refresh token reused',
        userId: expect.any(Number),
        sessionId: expect.any(String),
        ip: expect.any(String),
      });
    });

    it.each(['', 'refresh=abc', 'refresh=%F0%9F%8E%89.x'])(
      'refuses the cookie "%s"',
      async (cookie) => {
        await refresh(users.browser())
          .set('Cookie', cookie)
          .expect(401, { statusCode: 401, message: 'Login required' });
      },
    );
  });

  describe('logout', () => {
    it('ends this session only', async () => {
      const { browser, email, password } = await users.register();
      const other = users.browser();
      await login(other, email, password).expect(200);
      const cookie = cookieOf(await refresh(browser).expect(200));

      const response = await browser.post('/api/auth/logout').expect(204);
      expect(cookieOf(response)).toBe('refresh=');
      await refresh(users.browser()).set('Cookie', cookie).expect(401);
      await refresh(other).expect(200);
    });

    it('also answers 204 without a session', async () => {
      await users.browser().post('/api/auth/logout').expect(204);
    });

    it('can end all sessions of the user, and only those', async () => {
      const { browser, email, password, accessToken } = await users.register();
      const bystander = await users.register();
      const other = users.browser();
      await login(other, email, password).expect(200);

      await browser
        .post('/api/auth/logout-all')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(204);

      await refresh(browser).expect(401);
      await refresh(other).expect(401);
      await refresh(bystander.browser).expect(200);
    });
  });

  describe('change-password', () => {
    const change = (
      { browser, accessToken }: { browser: Browser; accessToken: string },
      currentPassword: string,
      newPassword: string,
    ) =>
      browser
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ currentPassword, newPassword });

    it('replaces the password and ends all other sessions', async () => {
      const user = await users.register();
      const other = users.browser();
      await login(other, user.email, user.password).expect(200);
      const newPassword = randomUUID();

      await change(user, user.password, newPassword).expect(204);

      await refresh(user.browser).expect(200);
      await refresh(other).expect(401);
      await login(users.browser(), user.email, user.password).expect(401);
      await login(users.browser(), user.email, newPassword).expect(200);
      expect(events()).toContainEqual({
        event: 'password changed',
        userId: expect.any(Number),
        ip: expect.any(String),
      });
    });

    it('needs the current password and limits guesses', async () => {
      const user = await users.register();
      await change(user, randomUUID(), randomUUID()).expect(403, {
        statusCode: 403,
        message: 'The current password is wrong',
      });
      const guesses = await Promise.all(
        Array.from({ length: 12 }, () =>
          change(user, randomUUID(), randomUUID()),
        ),
      );
      expect(guesses.some(({ status }) => status === 429)).toBe(true);
      await login(users.browser(), user.email, user.password).expect(200);
    });

    it('applies the rules for new passwords', async () => {
      const user = await users.register();
      await change(user, user.password, 'qwerty123456').expect(400);
    });
  });

  it.each([
    ['get', 'me'],
    ['post', 'logout-all'],
    ['post', 'change-password'],
  ] as const)('needs an access token to %s %s', async (method, path) => {
    const { browser } = await users.register();
    for (const header of ['', 'Bearer ', 'Bearer abc', 'Basic abc']) {
      await browser[method](`/api/auth/${path}`)
        .set('Authorization', header)
        .expect(401, { statusCode: 401, message: 'Login required' });
    }
  });

  it('limits one address that tries many accounts', async () => {
    const ip = randomIp();
    const guesses = await Promise.all(
      Array.from({ length: 30 }, () =>
        login(users.browser(ip), users.newEmail(), randomUUID()),
      ),
    );
    expect(guesses.some(({ status }) => status === 429)).toBe(true);
  });
});
