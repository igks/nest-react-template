import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource, Like, type Repository } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { PasswordResetsService } from '../src/password-resets/password-resets.service.js';
import { SessionEntity } from '../src/sessions/session.entity.js';
import { endSessions } from '../src/users/end-sessions.js';
import { UserEntity } from '../src/users/user.entity.js';
import { pageHeaders } from './support/page-headers.js';
import { startTestApp } from './support/test-app.js';

describe('the command that ends sessions', () => {
  const run = randomUUID();
  let count = 0;
  let app: NestExpressApplication;
  let users: Repository<UserEntity>;
  let sessions: Repository<SessionEntity>;
  let links: PasswordResetsService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    ({ app } = await startTestApp(moduleRef));
    await app.get(DataSource).runMigrations();
    users = app.get(DataSource).getRepository(UserEntity);
    sessions = app.get(DataSource).getRepository(SessionEntity);
    links = app.get(PasswordResetsService);
  });

  afterAll(async () => {
    await users?.delete({ email: Like(`%${run}%`) });
    await app?.close();
  });

  const post = (path: string) =>
    request(app.getHttpServer())
      .post(`/api/auth/${path}`)
      .set(pageHeaders(app));

  async function register() {
    const email = `ending-${++count}.${run}@example.test`;
    const response = await post('register')
      .send({ email, password: randomUUID() })
      .expect(201);
    const cookie = response.get('Set-Cookie')![0]!.split(';')[0]!;
    const { id } = await users.findOneByOrFail({ email });
    return { id, email, cookie };
  }

  it('ends all sessions of one account and no others', async () => {
    const account = await register();
    const other = await register();

    await endSessions([` ${account.email.toUpperCase()} `]);

    expect(await sessions.countBy({ userId: account.id })).toBe(0);
    await post('refresh').set('Cookie', account.cookie).expect(401);
    await post('refresh').set('Cookie', other.cookie).expect(200);
  });

  it('ends the sessions of all accounts', async () => {
    const accounts = [await register(), await register()];

    await endSessions(['--all']);

    expect(await sessions.count()).toBe(0);
    for (const { cookie } of accounts) {
      await post('refresh').set('Cookie', cookie).expect(401);
    }
  });

  it('ends the open reset links of one account and no others', async () => {
    const account = await register();
    const other = await register();
    const token = await links.create(account.id);
    const others = await links.create(other.id);

    await endSessions([account.email]);

    expect(await links.findUserId(token)).toBeUndefined();
    expect(await links.findUserId(others)).toBe(other.id);
  });

  it('ends the open reset links of all accounts', async () => {
    const accounts = [await register(), await register()];
    const tokens = await Promise.all(
      accounts.map(({ id }) => links.create(id)),
    );

    await endSessions(['--all']);

    for (const token of tokens) {
      expect(await links.findUserId(token)).toBeUndefined();
    }
  });

  it('refuses an unknown email', async () => {
    const { id } = await register();
    await expect(endSessions([`nobody.${run}@example.test`])).rejects.toThrow(
      'No account has this email',
    );
    expect(await sessions.countBy({ userId: id })).toBe(1);
  });

  it.each([[[]], [['a@example.test', '--all']], [['--everyone']]])(
    'refuses the arguments %j',
    async (args: string[]) => {
      const { id } = await register();
      await expect(endSessions(args)).rejects.toThrow(
        'npm run user:end-sessions -- <email>',
      );
      expect(await sessions.countBy({ userId: id })).toBe(1);
    },
  );
});
