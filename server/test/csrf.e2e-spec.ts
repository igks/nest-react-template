import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource, Like, type Repository } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { createApiDocument } from '../src/openapi.js';
import { SessionEntity } from '../src/sessions/session.entity.js';
import { UserEntity } from '../src/users/user.entity.js';
import { pageHeaders } from './support/page-headers.js';
import { startTestApp } from './support/test-app.js';

describe('CSRF protection with MySQL', () => {
  const run = randomUUID();
  let count = 0;
  let app: NestExpressApplication;
  let users: Repository<UserEntity>;
  let sessions: Repository<SessionEntity>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    ({ app } = await startTestApp(moduleRef));
    await app.get(DataSource).runMigrations();
    users = app.get(DataSource).getRepository(UserEntity);
    sessions = app.get(DataSource).getRepository(SessionEntity);
  });

  afterAll(async () => {
    await users?.delete({ email: Like(`%${run}%`) });
    await app?.close();
  });

  const newEmail = () => `csrf-${++count}.${run}@example.test`;

  const post = (route: string) =>
    request(app.getHttpServer()).post(`/api/auth/${route}`);

  async function newLogin() {
    const credentials = { email: newEmail(), password: randomUUID() };
    const response = await post('register')
      .set(pageHeaders(app))
      .send(credentials)
      .expect(201);
    const user = await users.findOneByOrFail({ email: credentials.email });
    const cookie = response.get('Set-Cookie')![0]!.split(';')[0]!;
    const accessToken: string = response.body.accessToken;
    return { ...credentials, user, cookie, accessToken };
  }

  const routes = [
    'change-password',
    'forgot-password',
    'login',
    'logout',
    'logout-all',
    'refresh',
    'register',
    'registration-link',
    'reset-password',
  ];

  it('is tested on every route that changes something', () => {
    const { paths } = createApiDocument(app);
    const found = Object.entries(paths)
      .filter(([path]) => path.startsWith('/api/auth/'))
      .filter(([, item]) => Object.keys(item).some((key) => key !== 'get'))
      .map(([path]) => path.replace('/api/auth/', ''));
    expect(found.sort()).toEqual(routes);
  });

  describe.each(routes)('POST %s', (route) => {
    it.each([
      ['no Origin', { Origin: undefined }],
      ['another Origin', { Origin: 'https://evil.example' }],
      ['the Origin "null"', { Origin: 'null' }],
      ['no custom header', { 'X-CSRF': undefined }],
      ['neither header', { Origin: undefined, 'X-CSRF': undefined }],
    ])('refuses %s and changes nothing', async (_case, changes) => {
      const { user, email, password, cookie, accessToken } = await newLogin();
      const newcomer = newEmail();
      const bodies: Record<string, object> = {
        login: { email, password },
        'forgot-password': { email },
        'reset-password': { token: 'unknown', newPassword: randomUUID() },
        register: { email: newcomer, password },
        'registration-link': { email: newcomer },
        'change-password': {
          currentPassword: password,
          newPassword: randomUUID(),
        },
      };
      const headers = Object.entries({ ...pageHeaders(app), ...changes });

      const response = await post(route)
        .set(Object.fromEntries(headers.filter(([, value]) => value)))
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Cookie', cookie)
        .send(bodies[route])
        .expect(403, { statusCode: 403, message: 'Request from another site' });

      expect(response.get('Set-Cookie')).toBeUndefined();
      expect(await users.findOneByOrFail({ id: user.id })).toEqual(user);
      expect(await users.countBy({ email: newcomer })).toBe(0);
      expect(await sessions.countBy({ userId: user.id })).toBe(1);
      await post('refresh')
        .set(pageHeaders(app))
        .set('Cookie', cookie)
        .expect(200);
    });
  });

  it('gives no access to "me" with the cookie alone', async () => {
    const { cookie } = await newLogin();
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set(pageHeaders(app))
      .set('Cookie', cookie)
      .expect(401, { statusCode: 401, message: 'Login required' });
  });
});
