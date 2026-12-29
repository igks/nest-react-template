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
import { RegistrationLinkEntity } from '../src/registration-links/registration-link.entity.js';
import { SessionsService } from '../src/sessions/sessions.service.js';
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

  describe('registration', () => {
    it.each<[string, string, () => Partial<AppConfig>]>([
      ['link', 'the verification is on', () => ({})],
      [
        'password',
        'only mail is on',
        () => ({ emailVerificationEnabled: false }),
      ],
      [
        'password',
        'the verification and mail are off',
        () => ({ emailVerificationEnabled: false, mail: null }),
      ],
      [
        'closed',
        'registration is closed',
        () => ({ registrationEnabled: false }),
      ],
    ])('answers "%s" when %s', async (method, _case, changes) => {
      await app.close();
      ({ app, logs } = await start(changes()));
      users = app.get(DataSource).getRepository(UserEntity);
      links = app.get(DataSource).getRepository(RegistrationLinkEntity);
      const { body, headers } = await request(app.getHttpServer())
        .get('/api/auth/registration')
        .expect(200);
      expect(body).toEqual({ method });
      expect(headers['cache-control']).toBe('no-store');
    });
  });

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

  describe('register with a link', () => {
    const refused = {
      statusCode: 400,
      message: 'This link no longer works. Ask for a new one.',
    };

    afterEach(() => {
      jest.restoreAllMocks();
    });

    const register = (
      email: string,
      token: unknown,
      password: unknown = randomUUID(),
    ) => post('register').send({ email, password, token });

    async function newLink(email: string): Promise<string> {
      const before = events('registration link mail sent').length;
      await askForLink(email).expect(202);
      await until(() => events('registration link mail sent').length > before);
      return linkIn(mailServer.sentTo(email).at(-1)!.text).token;
    }

    it('creates the account, logs in and uses up the link', async () => {
      const email = newEmail();
      const password = randomUUID();
      const token = await newLink(email);

      const response = await register(
        email.toUpperCase(),
        token,
        password,
      ).expect(201);

      expect(response.body.accessToken).toEqual(expect.any(String));
      expect(response.get('Set-Cookie')).toHaveLength(1);
      expect(await links.countBy({ email })).toBe(0);
      await post('login').send({ email, password }).expect(200);
      await register(email, token).expect(400, refused);
    });

    it('gives the same answer for every link that does not work', async () => {
      const email = newEmail();
      const other = newEmail();
      const expired = await newLink(email);
      await links.update({ email }, { expiresAt: new Date(Date.now() - 1) });
      const others = await newLink(other);

      for (const token of [expired, others, 'A'.repeat(43), '']) {
        await register(email, token).expect(400, refused);
      }
      expect(await users.countBy({ email })).toBe(0);
      expect(events('registration failed')).toHaveLength(4);
      await register(other, others).expect(201);
    });

    it('lets one of two requests at once use a link', async () => {
      const email = newEmail();
      const token = await newLink(email);
      const answers = await Promise.all([
        register(email, token),
        register(email, token),
      ]);
      expect(answers.map(({ status }) => status).toSorted()).toEqual([
        201, 400,
      ]);
      expect(await users.countBy({ email })).toBe(1);
    });

    it('makes one account when two links are used at once', async () => {
      for (let round = 1; round <= 5; round++) {
        const email = newEmail();
        const tokens = [await newLink(email), await newLink(email)];
        const answers = await Promise.all(
          tokens.map((token) => register(email, token)),
        );
        expect(answers.map(({ status }) => status).toSorted()).toEqual([
          201, 400,
        ]);
        expect(await users.countBy({ email })).toBe(1);
      }
    });

    it('ends the other links of the email and no others', async () => {
      const email = newEmail();
      const other = newEmail();
      const first = await newLink(email);
      const second = await newLink(email);
      const others = await newLink(other);
      await register(email, first).expect(201);
      await register(email, second).expect(400, refused);
      await register(other, others).expect(201);
    });

    it('says so when the account was made in the meantime', async () => {
      const email = newEmail();
      const token = await newLink(email);
      await users.save({ email, passwordHash: 'not a hash' });
      const { body } = await register(email, token).expect(409);
      expect(body.message).toBe('This email already has an account');
      expect(await users.findOneByOrFail({ email })).toMatchObject({
        passwordHash: 'not a hash',
      });
    });

    it.each([
      ['too short', 'short'],
      ['too common', 'password1234'],
    ])(
      'refuses a password that is %s, and keeps the link',
      async (_case, bad) => {
        const email = newEmail();
        const token = await newLink(email);
        const { body } = await register(email, token, bad).expect(400);
        expect(body.details.join()).toContain('password');
        await register(email, token).expect(201);
      },
    );

    it.each([
      ['null', null],
      ['a list', ['A']],
      ['a long text', 'A'.repeat(129)],
    ])('refuses %s as a token', async (_case, token) => {
      const email = newEmail();
      const { body } = await register(email, token).expect(400);
      expect(body.details.join()).toContain('token');
      expect(await users.countBy({ email })).toBe(0);
    });

    it('stores nothing when the session cannot be started', async () => {
      const email = newEmail();
      const token = await newLink(email);
      const startSession = jest
        .spyOn(app.get(SessionsService), 'start')
        .mockRejectedValueOnce(new Error('MySQL is down'));
      await register(email, token).expect(500);
      expect(startSession).toHaveBeenCalledTimes(1);
      expect(await users.countBy({ email })).toBe(0);
      await register(email, token).expect(201);
    });

    it('is refused when registration is closed', async () => {
      const email = newEmail();
      const token = await newLink(email);
      const open = app;
      ({ app } = await start({ registrationEnabled: false }));
      try {
        const { body } = await register(email, token).expect(403);
        expect(body.message).toBe('Registration is closed');
      } finally {
        await app.close();
        app = open;
      }
      expect(await users.countBy({ email })).toBe(0);
    });

    it.each([
      ['is missing', undefined],
      ['is empty', ''],
    ])('makes no account when the token %s', async (_case, token) => {
      const email = newEmail();
      const response = await register(email, token).expect(400, refused);
      expect(response.get('Set-Cookie')).toBeUndefined();
      expect(await users.countBy({ email })).toBe(0);
      expect(events('registered')).toEqual([]);
      expect(events('registration failed')).toHaveLength(1);
    });

    it('does not say without a link that an email has an account', async () => {
      const { email } = await newAccount();
      await register(email, undefined).expect(400, refused);
    });

    it.each<[string, () => Partial<AppConfig>]>([
      ['mail is on', () => ({})],
      ['mail is off', () => ({ mail: null })],
    ])(
      'needs no token when the verification is off and %s',
      async (_case, changes) => {
        await app.close();
        ({ app, logs } = await start({
          emailVerificationEnabled: false,
          ...changes(),
        }));
        users = app.get(DataSource).getRepository(UserEntity);
        links = app.get(DataSource).getRepository(RegistrationLinkEntity);
        await register(newEmail(), undefined).expect(201);
        await register(newEmail(), 'unknown').expect(201);
      },
    );

    it('logs the registration and the failure, without secrets', async () => {
      const email = newEmail();
      const password = randomUUID();
      const token = await newLink(email);
      await register(email, token, password).expect(201);
      await register(email, token, password).expect(400);
      const { id } = await users.findOneByOrFail({ email });
      expect(events('registered')).toEqual([
        { event: 'registered', userId: id },
      ]);
      expect(events('registration failed')).toEqual([
        { event: 'registration failed' },
      ]);
      const text = JSON.stringify(logs);
      for (const secret of [token, password, email]) {
        expect(text).not.toContain(secret);
      }
    });
  });
});
