import { createHash, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource, Like, type Repository } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { AppConfig } from '../src/config/app-config.js';
import { loadAppConfig } from '../src/config/load-config.js';
import { RegistrationLinkEntity } from '../src/registration-links/registration-link.entity.js';
import { UserEntity } from '../src/users/user.entity.js';
import { MailServer, until } from './support/mail-server.js';
import { pageHeaders } from './support/page-headers.js';
import { type LogLine, startTestApp } from './support/test-app.js';

const minute = 60 * 1000;

describe('registration by email', () => {
  const run = randomUUID();
  let count = 0;
  let addresses = 0;
  let app: NestExpressApplication;
  let logs: LogLine[];
  let mailServer: MailServer;
  let users: Repository<UserEntity>;
  let links: Repository<RegistrationLinkEntity>;

  async function start(changes: Partial<AppConfig> = {}) {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AppConfig)
      .useValue({
        ...loadAppConfig(),
        registrationEnabled: true,
        mail: mailServer.config,
        emailVerificationEnabled: true,
        ...changes,
      })
      .compile();
    return startTestApp(moduleRef);
  }

  beforeAll(async () => {
    mailServer = await MailServer.start();
  });

  beforeEach(async () => {
    mailServer.mails.length = 0;
    mailServer.answer = () => 200;
    ({ app, logs } = await start());
    await app.get(DataSource).runMigrations();
    users = app.get(DataSource).getRepository(UserEntity);
    links = app.get(DataSource).getRepository(RegistrationLinkEntity);
  });

  afterEach(async () => {
    await links?.delete({ email: Like(`%${run}%`) });
    await users?.delete({ email: Like(`%${run}%`) });
    await app?.close();
  });

  afterAll(async () => {
    await mailServer?.stop();
  });

  const newEmail = () => `new-${++count}.${run}@example.test`;

  const newAddress = () => `198.51.100.${++addresses % 250}`;

  async function newAccount() {
    const email = newEmail();
    const { id } = await users.save({ email, passwordHash: 'not a hash' });
    return { id, email };
  }

  const post = (path: string, ip = newAddress()) =>
    request(app.getHttpServer())
      .post(`/api/auth/${path}`)
      .set(pageHeaders(app))
      .set('X-Forwarded-For', ip);

  const askForLink = (email: unknown, ip?: string) =>
    post('registration-link', ip).send({ email });

  const events = (event: string) =>
    logs
      .map(({ data }) => data as Record<string, unknown> | undefined)
      .filter((data) => data?.event === event);

  const allHandled = (requests: number) =>
    until(() => events('registration link requested').length === requests);

  function linkIn(text: string) {
    const [link] = /^http\S+#\S+$/m.exec(text)!;
    const { origin, pathname, search, hash } = new URL(link);
    const { token, email } = Object.fromEntries(
      new URLSearchParams(hash.slice(1)),
    );
    return { page: origin + pathname + search, token: token!, email };
  }

  describe('registration-link', () => {
    it('sends a link that works for 10 minutes and stores only its hash', async () => {
      const email = newEmail();
      const before = Date.now();

      await askForLink(email).expect(202, '');
      await until(() => mailServer.mails.length === 1);

      const [mail] = mailServer.mails;
      expect(mail!.to).toEqual([email]);
      const link = linkIn(mail!.text);
      expect(link.email).toBe(email);
      expect(link.page).toBe(
        `${app.get(AppConfig).appOrigin}/complete-registration`,
      );
      expect(Buffer.from(link.token, 'base64url')).toHaveLength(32);
      const [stored, ...others] = await links.findBy({ email });
      expect(others).toEqual([]);
      expect(stored!.tokenHash).toEqual(
        createHash('sha256').update(link.token).digest(),
      );
      const lifetime = stored!.expiresAt.getTime() - before;
      expect(lifetime).toBeGreaterThanOrEqual(10 * minute - 1);
      expect(lifetime).toBeLessThan(10 * minute + 5000);
      expect(await users.countBy({ email })).toBe(0);
    });

    it('tells only the mailbox that the email has an account', async () => {
      const { email } = await newAccount();
      const known = await askForLink(email);
      const unknown = await askForLink(newEmail());
      await until(() => mailServer.mails.length === 2);

      expect([known.status, known.text]).toEqual([202, '']);
      expect([unknown.status, unknown.text]).toEqual([202, '']);
      const headersOf = ({ headers }: request.Response) =>
        Object.entries(headers).filter(
          ([name]) =>
            !['date', 'x-request-id'].includes(name) &&
            !name.startsWith('ratelimit'),
        );
      expect(headersOf(known)).toEqual(headersOf(unknown));
      expect(known.headers['cache-control']).toBe('no-store');

      const [mail] = mailServer.sentTo(email);
      const { appOrigin } = app.get(AppConfig);
      expect(mail!.subject).toBe('You already have an account');
      expect(mail!.text).toContain(`${appOrigin}/login`);
      expect(mail!.text).toContain(`${appOrigin}/forgot-password`);
      expect(mail!.text).not.toContain('#');
      expect(await links.countBy({ email })).toBe(0);
    });

    it('answers before the mail is sent', async () => {
      let send: (status: number) => void = () => {};
      mailServer.answer = () => new Promise((resolve) => (send = resolve));
      await askForLink(newEmail()).expect(202);
      await until(() => mailServer.mails.length === 1);
      send(200);
    });

    it('treats every letter case as the same email', async () => {
      const { email } = await newAccount();
      await askForLink(` ${email.toUpperCase()} `).expect(202);
      const other = newEmail();
      await askForLink(other.toUpperCase()).expect(202);
      await until(() => mailServer.mails.length === 2);
      expect(mailServer.sentTo(email)[0]!.subject).toContain('already');
      expect(linkIn(mailServer.sentTo(other)[0]!.text).email).toBe(other);
    });

    it.each(['ann+todos', 'rené', "o'neil&co=x"])(
      'keeps %s in the link as it is',
      async (name) => {
        const email = `${name}.${newEmail()}`;
        await askForLink(email).expect(202);
        await until(() => mailServer.mails.length === 1);
        expect(linkIn(mailServer.mails[0]!.text).email).toBe(email);
      },
    );

    it('builds the mails without anything else from the request', async () => {
      const { email } = await newAccount();
      for (const each of [email, newEmail()]) {
        await askForLink(each)
          .set('Host', 'evil.example')
          .set('X-Forwarded-Host', 'evil.example')
          .set('Referer', 'https://evil.example/')
          .expect(202);
      }
      await until(() => mailServer.mails.length === 2);
      expect(JSON.stringify(mailServer.mails)).not.toContain('evil');
    });

    it.each([
      ['without an account', async () => newEmail()],
      ['with an account', async () => (await newAccount()).email],
    ])('sends 3 mails an hour to an email %s', async (_case, getEmail) => {
      const email = await getEmail();
      for (let sent = 1; sent <= 3; sent++) {
        await askForLink(email).expect(202, '');
        await until(
          () => events('registration link mail sent').length === sent,
        );
      }
      await askForLink(email.toUpperCase()).expect(202, '');
      await until(() => events('registration link limited').length === 1);
      const other = newEmail();
      await askForLink(other).expect(202);
      await until(() => mailServer.sentTo(other).length === 1);
      expect(mailServer.sentTo(email)).toHaveLength(3);
    });

    it('sends one mail for two requests at once', async () => {
      let send: (status: number) => void = () => {};
      mailServer.answer = () => new Promise((resolve) => (send = resolve));
      const email = newEmail();
      await Promise.all([askForLink(email), askForLink(email)]);
      await allHandled(2);
      await until(() => mailServer.mails.length === 1);
      await until(() => events('registration link limited').length === 1);
      send(200);
      expect(await links.countBy({ email })).toBe(1);
    });

    it('sends at most 40 mails a day, and leaves the resets alone', async () => {
      const { email } = await newAccount();
      for (let mail = 1; mail <= 41; mail++) {
        await askForLink(newEmail()).expect(202, '');
      }
      await allHandled(41);
      await until(() => mailServer.mails.length === 40);
      await until(() => events('registration link limited').length === 1);
      expect(events('registration link limited')).toEqual([
        expect.objectContaining({ reason: 'daily limit of all accounts' }),
      ]);
      expect(await links.countBy({ email: Like(`%${run}%`) })).toBe(40);

      await post('forgot-password').send({ email }).expect(202);
      await until(() => mailServer.sentTo(email).length === 1);
    });

    it('answers 429 to a client after 20 requests, and to no other', async () => {
      const client = newAddress();
      for (let requests = 1; requests <= 20; requests++) {
        await askForLink(newEmail(), client).expect(202);
      }
      const limited = await askForLink(newEmail(), client).expect(429);
      expect(Number(limited.headers['retry-after'])).toBeGreaterThan(3500);
      await askForLink(newEmail()).expect(202);
      await post('forgot-password', client)
        .send({ email: newEmail() })
        .expect(202);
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
      expect(events('registration link requested')).toEqual([]);
    });

    it('logs no email, token or link', async () => {
      const { id, email } = await newAccount();
      const unknown = newEmail();
      await askForLink(email).expect(202);
      await askForLink(unknown).expect(202);
      await until(() => events('registration link mail sent').length === 2);

      expect(events('registration link requested')).toEqual(
        expect.arrayContaining([
          { event: 'registration link requested', userId: id },
          { event: 'registration link requested' },
        ]),
      );
      const text = JSON.stringify(logs);
      expect(text).not.toContain(run);
      expect(text).not.toContain(
        linkIn(mailServer.sentTo(unknown)[0]!.text).token,
      );
      expect(text).not.toContain('#token');
    });

    it('finishes what it has begun when the app stops', async () => {
      const email = newEmail();
      await askForLink(email).expect(202);
      await app.close();
      expect(mailServer.sentTo(email)).toHaveLength(1);
      expect(logs.filter(({ level }) => level === 'error')).toEqual([]);
      ({ app, logs } = await start());
      users = app.get(DataSource).getRepository(UserEntity);
      links = app.get(DataSource).getRepository(RegistrationLinkEntity);
    });

    it.each<[string, () => Partial<AppConfig>, string]>([
      [
        'registration is closed',
        () => ({ registrationEnabled: false }),
        'Registration is closed',
      ],
      [
        'the verification is off and mail is on',
        () => ({ emailVerificationEnabled: false }),
        'Email verification is turned off',
      ],
      [
        'the verification and mail are off',
        () => ({ emailVerificationEnabled: false, mail: null }),
        'Email verification is turned off',
      ],
    ])('is refused when %s', async (_case, changes, message) => {
      const email = newEmail();
      const open = app;
      ({ app } = await start(changes()));
      try {
        await askForLink(email).expect(403, { statusCode: 403, message });
      } finally {
        await app.close();
        app = open;
      }
      expect(await links.countBy({ email })).toBe(0);
      expect(mailServer.mails).toEqual([]);
    });

    it('deletes only expired links in the hourly cleanup', async () => {
      const link = (expiresAt: number) => {
        const email = newEmail();
        const tokenHash = createHash('sha256').update(email).digest();
        return { email, tokenHash, expiresAt: new Date(expiresAt) };
      };
      const expired = link(Date.now() - 1000);
      const open = link(Date.now() + minute);
      await links.insert([expired, open]);

      await app
        .get(SchedulerRegistry)
        .getCronJob('registration-link-cleanup')
        .fireOnTick();

      await until(
        async () => (await links.countBy({ email: expired.email })) === 0,
      );
      expect(await links.countBy({ email: open.email })).toBe(1);
    });
  });
});
