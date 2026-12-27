import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource, In, Like, type Repository } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { UnitOfWork } from '../src/database/unit-of-work.js';
import { SessionsService } from '../src/sessions/sessions.service.js';
import { UserEntity } from '../src/users/user.entity.js';
import { UsersService } from '../src/users/users.service.js';
import { pageHeaders } from './support/page-headers.js';
import { type LogLine, startTestApp } from './support/test-app.js';

describe('unit of work with MySQL', () => {
  const run = randomUUID();
  let count = 0;
  let app: NestExpressApplication;
  let logs: LogLine[];
  let users: Repository<UserEntity>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SessionsService)
      .useValue({ start: () => Promise.reject(new Error('No session')) })
      .compile();
    ({ app, logs } = await startTestApp(moduleRef));
    await app.get(DataSource).runMigrations();
    users = app.get(DataSource).getRepository(UserEntity);
  });

  afterAll(async () => {
    await users?.delete({ email: Like(`%${run}%`) });
    await app?.close();
  });

  const newEmail = () => `unit-${++count}.${run}@example.test`;

  it('creates no account when its session cannot be started', async () => {
    const email = newEmail();
    const response = await request(app.getHttpServer())
      .post('/api/auth/register')
      .set(pageHeaders(app))
      .send({ email, password: randomUUID() })
      .expect(500);
    expect(response.get('Set-Cookie')).toBeUndefined();
    expect(await users.countBy({ email })).toBe(0);
    expect(logs.filter(({ context }) => context === 'Security')).toEqual([]);
  });

  const create = (email: string) =>
    app.get(UsersService).create(email, 'no password');

  it('saves at once when a service runs alone', async () => {
    const email = newEmail();
    await create(email);
    expect(await users.countBy({ email })).toBe(1);
  });

  it('saves everything when the work succeeds', async () => {
    const emails = [newEmail(), newEmail()];
    await app.get(UnitOfWork).run(async () => {
      for (const email of emails) {
        await create(email);
      }
      expect(await users.countBy({ email: In(emails) })).toBe(0);
    });
    expect(await users.countBy({ email: In(emails) })).toBe(2);
  });

  it('undoes work inside other work that fails later', async () => {
    const unitOfWork = app.get(UnitOfWork);
    const email = newEmail();
    const failed = unitOfWork.run(async () => {
      await unitOfWork.run(() => create(email));
      throw new Error('Later step failed');
    });
    await expect(failed).rejects.toThrow('Later step failed');
    expect(await users.countBy({ email })).toBe(0);
  });

  it('keeps units of work that run at the same time apart', async () => {
    const [kept, undone] = [newEmail(), newEmail()];
    const unitOfWork = app.get(UnitOfWork);
    const results = await Promise.allSettled([
      unitOfWork.run(() => create(kept)),
      unitOfWork.run(async () => {
        await create(undone);
        throw new Error('Failed');
      }),
    ]);
    expect(results.map(({ status }) => status)).toEqual([
      'fulfilled',
      'rejected',
    ]);
    expect(await users.countBy({ email: kept })).toBe(1);
    expect(await users.countBy({ email: undone })).toBe(0);
  });
});
