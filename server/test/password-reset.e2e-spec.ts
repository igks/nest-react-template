import { createHash, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource, Like, type Repository } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { AppConfig } from '../src/config/app-config.js';
import { loadAppConfig } from '../src/config/load-config.js';
import { PasswordResetEntity } from '../src/password-resets/password-reset.entity.js';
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

  async function start(mail: AppConfig['mail']) {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AppConfig)
      .useValue({ ...loadAppConfig(), mail })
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

    it('sends at most 80 links a day, and says nothing', async () => {
      const accounts = await users.save(
        Array.from({ length: 81 }, () => ({
          email: newEmail(),
          passwordHash: 'not a hash',
        })),
      );
      for (const { email } of accounts) {
        await askForLink(email).expect(202, '');
      }
      await allHandled(81);
      await until(() => mailServer.mails.length === 80);
      await until(() => events('password reset limited').length === 1);
      expect(events('password reset limited')).toEqual([
        expect.objectContaining({ reason: 'daily limit of all accounts' }),
      ]);
      expect(mailServer.mails).toHaveLength(80);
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
