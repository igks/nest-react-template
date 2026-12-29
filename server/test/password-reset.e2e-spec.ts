import { createHash, randomUUID } from 'node:crypto';
import { jest } from '@jest/globals';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource, Like, type Repository } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { AppConfig } from '../src/config/app-config.js';
import { loadAppConfig } from '../src/config/load-config.js';
import { PasswordResetEntity } from '../src/password-resets/password-reset.entity.js';
import { PasswordResetsService } from '../src/password-resets/password-resets.service.js';
import { SessionEntity } from '../src/sessions/session.entity.js';
import { SessionsService } from '../src/sessions/sessions.service.js';
import { UserEntity } from '../src/users/user.entity.js';
import { MailServer, until } from './support/mail-server.js';
import { pageHeaders } from './support/page-headers.js';
import { type LogLine, startTestApp } from './support/test-app.js';

const minute = 60 * 1000;

describe('password reset by email', () => {
  const run = randomUUID();
  let count = 0;
  let addresses = 0;
  let app: NestExpressApplication;
  let logs: LogLine[];
  let mailServer: MailServer;
  let users: Repository<UserEntity>;
  let resets: Repository<PasswordResetEntity>;

  async function start(
    mail: AppConfig['mail'],
    emailVerificationEnabled = false,
  ) {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AppConfig)
      .useValue({ ...loadAppConfig(), mail, emailVerificationEnabled })
      .compile();
    return startTestApp(moduleRef);
  }

  beforeAll(async () => {
    mailServer = await MailServer.start();
  });

  beforeEach(async () => {
    mailServer.mails.length = 0;
    mailServer.answer = () => 200;
    ({ app, logs } = await start(mailServer.config));
    await app.get(DataSource).runMigrations();
    users = app.get(DataSource).getRepository(UserEntity);
    resets = app.get(DataSource).getRepository(PasswordResetEntity);
  });

  afterEach(async () => {
    await users?.delete({ email: Like(`%${run}%`) });
    await app?.close();
  });

  afterAll(async () => {
    await mailServer?.stop();
  });

  const newEmail = () => `reset-${++count}.${run}@example.test`;

  const newAddress = () => `198.51.100.${++addresses % 250}`;

  async function newAccount() {
    const email = newEmail();
    const { id } = await users.save({ email, passwordHash: 'not a hash' });
    return { id, email };
  }

  const askForLink = (email: unknown, ip = newAddress()) =>
    request(app.getHttpServer())
      .post('/api/auth/forgot-password')
      .set(pageHeaders(app))
      .set('X-Forwarded-For', ip)
      .send({ email });

  const events = (event: string) =>
    logs
      .map(({ data }) => data as Record<string, unknown> | undefined)
      .filter((data) => data?.event === event);

  const allHandled = (requests: number) =>
    until(() => events('password reset requested').length === requests);

  const tokenIn = (text: string) => /#token=([\w-]+)/.exec(text)![1]!;

  describe('forgot-password', () => {
    it('sends a link that works for 10 minutes and stores only its hash', async () => {
      const { id, email } = await newAccount();
      const before = Date.now();

      await askForLink(email).expect(202, '');
      await until(() => mailServer.mails.length === 1);

      const [mail] = mailServer.mails;
      const token = tokenIn(mail!.text);
      expect(mail!.to).toEqual([email]);
      expect(mail!.text).toContain(
        `\n${app.get(AppConfig).appOrigin}/reset-password#token=${token}\n`,
      );
      expect(Buffer.from(token, 'base64url')).toHaveLength(32);
      const [reset, ...others] = await resets.findBy({ userId: id });
      expect(others).toEqual([]);
      expect(reset!.tokenHash).toEqual(
        createHash('sha256').update(token).digest(),
      );
      const lifetime = reset!.expiresAt.getTime() - before;
      expect(lifetime).toBeGreaterThanOrEqual(10 * minute - 1);
      expect(lifetime).toBeLessThan(10 * minute + 5000);
    });

    it('gives the same answer for an unknown email, and sends nothing', async () => {
      const { email } = await newAccount();
      const known = await askForLink(email);
      const unknown = await askForLink(newEmail());
      await allHandled(2);
      await until(() => mailServer.mails.length === 1);

      expect([unknown.status, unknown.text]).toEqual([202, '']);
      expect([known.status, known.text]).toEqual([202, '']);
      const headersOf = ({ headers }: request.Response) =>
        Object.entries(headers).filter(
          ([name]) =>
            !['date', 'x-request-id'].includes(name) &&
            !name.startsWith('ratelimit'),
        );
      expect(headersOf(unknown)).toEqual(headersOf(known));
      expect(known.headers['cache-control']).toBe('no-store');
      expect(mailServer.sentTo(email)).toHaveLength(1);
    });

    it('answers before the mail is sent', async () => {
      let send: (status: number) => void = () => {};
      mailServer.answer = () => new Promise((resolve) => (send = resolve));
      const { email } = await newAccount();
      await askForLink(email).expect(202);
      await until(() => mailServer.mails.length === 1);
      send(200);
    });

    it('sends to the stored address, whatever the letter case', async () => {
      const { email } = await newAccount();
      await askForLink(` ${email.toUpperCase()} `).expect(202);
      await until(() => mailServer.mails.length === 1);
      expect(mailServer.mails[0]!.to).toEqual([email]);
    });

    it('builds the link without anything from the request', async () => {
      const { email } = await newAccount();
      await askForLink(email)
        .set('Host', 'evil.example')
        .set('X-Forwarded-Host', 'evil.example')
        .set('Referer', 'https://evil.example/')
        .expect(202);
      await until(() => mailServer.mails.length === 1);
      expect(JSON.stringify(mailServer.mails)).not.toContain('evil');
    });

    it('sends at most 3 mails an hour to an account, and says nothing', async () => {
      const { email } = await newAccount();
      const other = await newAccount();
      for (let sent = 1; sent <= 3; sent++) {
        await askForLink(email).expect(202, '');
        await until(() => mailServer.mails.length === sent);
        await until(() => events('password reset mail sent').length === sent);
      }
      await askForLink(email).expect(202, '');
      await until(() => events('password reset limited').length === 1);
      await askForLink(other.email).expect(202);
      await until(() => mailServer.sentTo(other.email).length === 1);
      expect(mailServer.sentTo(email)).toHaveLength(3);
      expect(await resets.countBy({ userId: other.id })).toBe(1);
    });

    it('sends one mail for two requests at once', async () => {
      let send: (status: number) => void = () => {};
      mailServer.answer = () => new Promise((resolve) => (send = resolve));
      const { id, email } = await newAccount();
      await Promise.all([askForLink(email), askForLink(email)]);
      await allHandled(2);
      await until(() => mailServer.mails.length === 1);
      await until(() => events('password reset limited').length === 1);
      send(200);
      expect(await resets.countBy({ userId: id })).toBe(1);
    });

    it('does not count a mail that could not be sent', async () => {
      mailServer.answer = () => 422;
      const { email } = await newAccount();
      for (let failed = 1; failed <= 4; failed++) {
        await askForLink(email).expect(202, '');
        await until(
          () => events('password reset mail failed').length === failed,
        );
      }
      mailServer.answer = () => 200;
      mailServer.mails.length = 0;
      await askForLink(email).expect(202);
      await until(() => mailServer.mails.length === 1);
    });

    it('sends the same link again after a failed attempt', async () => {
      const answers = [503, 200];
      mailServer.answer = () => answers.shift()!;
      const { email } = await newAccount();
      await askForLink(email).expect(202);
      await until(() => mailServer.mails.length === 2);
      const [first, second] = mailServer.mails;
      expect(second).toEqual(first);
      expect(events('mail given up')).toEqual([]);
    });

    it.each([
      ['80 links a day', 80, false],
      ['40 links a day when registration needs mails too', 40, true],
    ])('sends at most %s, and says nothing', async (_case, limit, on) => {
      await app.close();
      ({ app, logs } = await start(mailServer.config, on));
      users = app.get(DataSource).getRepository(UserEntity);
      const accounts = await users.save(
        Array.from({ length: limit + 1 }, () => ({
          email: newEmail(),
          passwordHash: 'not a hash',
        })),
      );
      for (const { email } of accounts) {
        await askForLink(email).expect(202, '');
      }
      await allHandled(limit + 1);
      await until(() => mailServer.mails.length === limit);
      await until(() => events('password reset limited').length === 1);
      expect(events('password reset limited')).toEqual([
        expect.objectContaining({ reason: 'daily limit of all accounts' }),
      ]);
      expect(mailServer.mails).toHaveLength(limit);
    });

    it('answers 429 to a client after 20 requests, and to no other', async () => {
      const client = newAddress();
      for (let requests = 1; requests <= 20; requests++) {
        await askForLink(newEmail(), client).expect(202);
      }
      const limited = await askForLink(newEmail(), client).expect(429);
      expect(limited.body.message).toBe(
        'Too many requests for a link. Try again in 60 min',
      );
      expect(Number(limited.headers['retry-after'])).toBeGreaterThan(3500);
      await askForLink(newEmail()).expect(202);
      await allHandled(21);
    });

    it.each([
      ['nothing', undefined],
      ['no address', 'ann'],
      ['a list', ['ann@example.test']],
      ['too long an address', `${'a'.repeat(250)}@example.test`],
    ])('refuses %s', async (_case, email) => {
      const { body } = await askForLink(email).expect(400);
      expect(body.details.join()).toContain('email');
      expect(events('password reset requested')).toEqual([]);
    });

    it('logs no email, token or link', async () => {
      const { id, email } = await newAccount();
      const unknown = newEmail();
      await askForLink(email).expect(202);
      await askForLink(unknown).expect(202);
      await allHandled(2);
      await until(() => mailServer.mails.length === 1);

      expect(events('password reset requested')).toEqual(
        expect.arrayContaining([
          { event: 'password reset requested', userId: id },
          { event: 'password reset requested' },
        ]),
      );
      const text = JSON.stringify(logs);
      expect(text).not.toContain(run);
      expect(text).not.toContain(tokenIn(mailServer.mails[0]!.text));
      expect(text).not.toContain('#token');
    });

    it('finishes what it has begun when the app stops', async () => {
      const { email } = await newAccount();
      await askForLink(email).expect(202);
      await app.close();
      expect(mailServer.sentTo(email)).toHaveLength(1);
      expect(logs.filter(({ level }) => level === 'error')).toEqual([]);
      ({ app, logs } = await start(null));
      users = app.get(DataSource).getRepository(UserEntity);
    });

    it('is closed when mail is turned off', async () => {
      const { id, email } = await newAccount();
      const open = app;
      ({ app } = await start(null));
      try {
        await askForLink(email).expect(403, {
          statusCode: 403,
          message: 'Password reset by email is turned off',
        });
      } finally {
        await app.close();
        app = open;
      }
      expect(await resets.countBy({ userId: id })).toBe(0);
    });
  });

  describe('reset-password', () => {
    const refused = {
      statusCode: 400,
      message: 'This link no longer works. Ask for a new one.',
    };
    let sessions: Repository<SessionEntity>;

    beforeEach(() => {
      sessions = app.get(DataSource).getRepository(SessionEntity);
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    const post = (path: string) =>
      request(app.getHttpServer())
        .post(`/api/auth/${path}`)
        .set(pageHeaders(app))
        .set('X-Forwarded-For', newAddress());

    const login = (email: string, password: string) =>
      post('login').send({ email, password });

    const reset = (token: unknown, newPassword: unknown = randomUUID()) =>
      post('reset-password').send({ token, newPassword });

    async function register() {
      const email = newEmail();
      const password = randomUUID();
      const response = await post('register')
        .send({ email, password })
        .expect(201);
      const cookie = response.get('Set-Cookie')![0]!.split(';')[0]!;
      const { id } = await users.findOneByOrFail({ email });
      return { id, email, password, cookie };
    }

    async function newLink(email: string): Promise<string> {
      const before = events('password reset mail sent').length;
      await askForLink(email).expect(202);
      await until(() => events('password reset mail sent').length > before);
      return tokenIn(mailServer.sentTo(email).at(-1)!.text);
    }

    async function expectUnchanged(account: {
      id: number;
      email: string;
      password: string;
    }) {
      expect(await sessions.countBy({ userId: account.id })).toBe(1);
      await login(account.email, account.password).expect(200);
    }

    it('sets the password, ends all sessions and tells the user', async () => {
      const account = await register();
      const other = await register();
      await login(account.email, account.password).expect(200);
      const token = await newLink(account.email);
      const newPassword = randomUUID();

      const response = await reset(token, newPassword)
        .set('Cookie', account.cookie)
        .expect(204);

      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.get('Set-Cookie')).toEqual([
        expect.stringMatching(/^refresh=;.*Expires=Thu, 01 Jan 1970/),
      ]);
      expect(await sessions.countBy({ userId: account.id })).toBe(0);
      expect(await resets.countBy({ userId: account.id })).toBe(0);
      await post('refresh').set('Cookie', account.cookie).expect(401);
      await login(account.email, account.password).expect(401);
      const { body } = await login(account.email, newPassword).expect(200);
      expect(body.mustChangePassword).toBe(false);
      await expectUnchanged(other);

      await until(() => mailServer.sentTo(account.email).length === 2);
      const { subject, text } = mailServer.sentTo(account.email)[1]!;
      expect(subject).toBe('Your password was changed');
      expect(text).not.toContain('#');
      expect(mailServer.sentTo(other.email)).toEqual([]);
    });

    it('gives the same answer for a used, expired and unknown link', async () => {
      const account = await register();
      const used = await newLink(account.email);
      const password = randomUUID();
      await reset(used, password).expect(204);
      const expired = await newLink(account.email);
      await resets.update(
        { userId: account.id },
        { expiresAt: new Date(Date.now() - 1) },
      );
      await login(account.email, password).expect(200);

      for (const token of [used, expired, 'A'.repeat(43), '']) {
        await reset(token).expect(400, refused);
      }
      await expectUnchanged({ ...account, password });
    });

    it('lets one of two requests at once use a link', async () => {
      const { email } = await register();
      const token = await newLink(email);
      const passwords = [randomUUID(), randomUUID()];
      const answers = await Promise.all(
        passwords.map((password) => reset(token, password)),
      );
      const statuses = answers.map(({ status }) => status);
      expect(statuses.toSorted()).toEqual([204, 400]);
      await login(email, passwords[statuses.indexOf(204)]!).expect(200);
      await login(email, passwords[statuses.indexOf(400)]!).expect(401);
    });

    it('ends the other links of the account', async () => {
      const account = await register();
      const other = await register();
      const first = await newLink(account.email);
      const second = await newLink(account.email);
      const others = await newLink(other.email);
      await reset(first).expect(204);
      await reset(second).expect(400, refused);
      await reset(others).expect(204);
    });

    it('lets one of two links win when both are used at once', async () => {
      const { email } = await register();
      const tokens = [await newLink(email), await newLink(email)];
      const answers = await Promise.all(tokens.map((token) => reset(token)));
      expect(answers.map(({ status }) => status).toSorted()).toEqual([
        204, 400,
      ]);
    });

    it.each([
      ['too short', 'short'],
      ['too common', 'password1234'],
      ['no text', 123_456_789_012],
    ])(
      'refuses a password that is %s, and keeps the link',
      async (_case, bad) => {
        const account = await register();
        const token = await newLink(account.email);
        const { body } = await reset(token, bad).expect(400);
        expect(body.details.join()).toContain('newPassword');
        await expectUnchanged(account);
        await reset(token).expect(204);
      },
    );

    it.each([
      ['nothing', undefined],
      ['a list', ['A']],
      ['a long text', 'A'.repeat(129)],
    ])('refuses %s as a token', async (_case, token) => {
      const { body } = await reset(token).expect(400);
      expect(body.details.join()).toContain('token');
    });

    it('replaces a temporary password', async () => {
      const { id, email } = await register();
      await users.update({ id }, { temporaryPasswordExpiresAt: new Date(0) });
      const newPassword = randomUUID();
      await reset(await newLink(email), newPassword).expect(204);
      const { body } = await login(email, newPassword).expect(200);
      expect(body.mustChangePassword).toBe(false);
    });

    it('changes nothing when the sessions cannot be ended', async () => {
      const account = await register();
      const token = await newLink(account.email);
      const endAll = jest
        .spyOn(app.get(SessionsService), 'endAll')
        .mockRejectedValueOnce(new Error('MySQL is down'));
      await reset(token).expect(500);
      expect(endAll).toHaveBeenCalledTimes(1);
      await expectUnchanged(account);
      expect(mailServer.sentTo(account.email)).toHaveLength(1);
      await reset(token).expect(204);
    });

    it('counts also when the user cannot be told', async () => {
      const { email } = await register();
      const token = await newLink(email);
      const newPassword = randomUUID();
      mailServer.answer = () => 422;
      await reset(token, newPassword).expect(204);
      await until(() => events('mail given up').length === 1);
      await login(email, newPassword).expect(200);
    });

    it('logs the reset and the failure, without secrets', async () => {
      const { id, email } = await register();
      const token = await newLink(email);
      const newPassword = randomUUID();
      logs.length = 0;
      await reset(token, newPassword).expect(204);
      await reset(token, newPassword).expect(400);
      expect(events('password reset')).toEqual([
        { event: 'password reset', userId: id },
      ]);
      expect(events('password reset failed')).toEqual([
        { event: 'password reset failed' },
      ]);
      const text = JSON.stringify(logs);
      for (const secret of [token, newPassword, email]) {
        expect(text).not.toContain(secret);
      }
    });

    describe('after a password change by the user', () => {
      async function change(
        account: { email: string; password: string; cookie: string },
        currentPassword: string,
      ) {
        const { body } = await login(account.email, account.password);
        return post('change-password')
          .set('Authorization', `Bearer ${body.accessToken}`)
          .set('Cookie', account.cookie)
          .send({ currentPassword, newPassword: randomUUID() });
      }

      it('refuses the open links of that user and no others', async () => {
        const account = await register();
        const other = await register();
        const token = await newLink(account.email);
        const others = await newLink(other.email);

        expect((await change(account, account.password)).status).toBe(204);

        await reset(token).expect(400, refused);
        await reset(others).expect(204);
      });

      it('keeps the links when the change was refused', async () => {
        const account = await register();
        const token = await newLink(account.email);
        expect((await change(account, 'a wrong password')).status).toBe(403);
        await reset(token).expect(204);
      });

      it('changes nothing when the links cannot be ended', async () => {
        const account = await register();
        jest
          .spyOn(app.get(PasswordResetsService), 'endAll')
          .mockRejectedValueOnce(new Error('MySQL is down'));
        expect((await change(account, account.password)).status).toBe(500);
        await login(account.email, account.password).expect(200);
      });
    });

    it('is closed when mail is turned off', async () => {
      const account = await register();
      const token = await newLink(account.email);
      const open = app;
      ({ app } = await start(null));
      try {
        await reset(token).expect(403, {
          statusCode: 403,
          message: 'Password reset by email is turned off',
        });
      } finally {
        await app.close();
        app = open;
      }
      await expectUnchanged(account);
    });
  });

  it('removes only expired links every hour', async () => {
    const { id } = await newAccount();
    const reset = (expiresAt: Date) =>
      resets.save({
        userId: id,
        tokenHash: createHash('sha256').update(randomUUID()).digest(),
        expiresAt,
      });
    const expired = await reset(new Date(Date.now() - 1));
    const open = await reset(new Date(Date.now() + minute));
    await app
      .get(SchedulerRegistry)
      .getCronJob('password-reset-cleanup')
      .fireOnTick();
    expect(await resets.countBy({ id: expired.id })).toBe(0);
    expect(await resets.countBy({ id: open.id })).toBe(1);
  });

  it('forgets the links of a deleted account', async () => {
    const { id, email } = await newAccount();
    await askForLink(email).expect(202);
    await until(() => mailServer.mails.length === 1);
    await users.delete({ id });
    expect(await resets.countBy({ userId: id })).toBe(0);
  });
});
