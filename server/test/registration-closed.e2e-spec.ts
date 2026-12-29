import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource, type Repository } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { AppConfig } from '../src/config/app-config.js';
import { loadAppConfig } from '../src/config/load-config.js';
import { UserEntity } from '../src/users/user.entity.js';
import { pageHeaders } from './support/page-headers.js';
import { startTestApp } from './support/test-app.js';

describe('REGISTRATION_ENABLED=false', () => {
  const email = `closed.${randomUUID()}@example.test`;
  let app: NestExpressApplication;
  let users: Repository<UserEntity>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AppConfig)
      .useValue({ ...loadAppConfig(), registrationEnabled: false })
      .compile();
    ({ app } = await startTestApp(moduleRef));
    await app.get(DataSource).runMigrations();
    users = app.get(DataSource).getRepository(UserEntity);
  });

  afterAll(async () => {
    await users?.delete({ email });
    await app?.close();
  });

  it('says so before anybody fills in a form', async () => {
    await request(app.getHttpServer())
      .get('/api/auth/registration')
      .expect('Cache-Control', 'no-store')
      .expect(200, { method: 'closed' });
  });

  it('refuses a good password and stores no account', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/register')
      .set(pageHeaders(app))
      .send({ email, password: randomUUID() })
      .expect(403, { statusCode: 403, message: 'Registration is closed' });
    expect(await users.countBy({ email })).toBe(0);
  });
});
