import { randomBytes } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { decodeJwt, SignJWT, UnsecuredJWT } from 'jose';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppConfig } from '../src/config/app-config.js';
import { createApiDocument } from '../src/openapi.js';
import { TodoEntity } from '../src/todos/todo.entity.js';
import { startE2eApp } from './support/e2e-app.js';
import { type TestUser, TestUsers } from './support/test-users.js';

const publicEndpoints = [
  'GET /api/health/live',
  'GET /api/health/ready',
  'POST /api/auth/login',
  'POST /api/auth/logout',
  'POST /api/auth/refresh',
  'POST /api/auth/register',
];

describe('access control with MySQL', () => {
  let app: NestExpressApplication;
  const users = new TestUsers(() => app);

  beforeAll(async () => {
    ({ app } = await startE2eApp());
  });

  afterAll(async () => {
    await users.remove();
    await app?.close();
  });

  const as = ({ browser, accessToken }: TestUser) => {
    const send = (method: 'get' | 'post' | 'patch' | 'delete', path = '') =>
      browser[method](`/api/todos${path}`).set(
        'Authorization',
        `Bearer ${accessToken}`,
      );
    return {
      list: async () => (await send('get').expect(200)).body.items,
      add: async (title: string) =>
        (await send('post').send({ title }).expect(201)).body,
      setDone: (id: number, done: boolean) =>
        send('patch', `/${id}`).send({ done }),
      remove: (id: number) => send('delete', `/${id}`),
    };
  };

  it('requires login on every endpoint that is not listed as public', async () => {
    const { paths } = createApiDocument(app);
    const open: string[] = [];
    for (const [path, operations] of Object.entries(paths)) {
      for (const method of Object.keys(operations)) {
        const { body } = await request(app.getHttpServer())
          [method as 'get'](path.replace('{id}', '1'))
          .set('Origin', app.get(AppConfig).appOrigin)
          .set('X-CSRF', '1');
        if (body.message !== 'Login required' || path.endsWith('/refresh')) {
          open.push(`${method.toUpperCase()} ${path}`);
        }
      }
    }
    expect(open.sort()).toEqual(publicEndpoints);
  });

  it('refuses a forged token', async () => {
    const { browser, accessToken } = await users.register();
    const claims = decodeJwt(accessToken);
    const [header, , signature] = accessToken.split('.');
    const otherUser = Buffer.from(
      JSON.stringify({ ...claims, sub: '1' }),
    ).toString('base64url');
    const forged = [
      new UnsecuredJWT(claims).encode(),
      `${header}.${otherUser}.${signature}`,
      await new SignJWT(claims)
        .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
        .sign(randomBytes(32)),
      await new SignJWT({ ...claims, exp: claims.iat! - 1 })
        .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
        .sign(app.get(AppConfig).accessTokenKeys[0]!),
    ];
    for (const token of forged) {
      await browser
        .get('/api/todos')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);
    }
    await browser
      .get('/api/todos')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
  });

  it('keeps the todos of two users apart', async () => {
    const ann = as(await users.register());
    const bob = as(await users.register());
    const todo = await bob.add('private');
    const own = await ann.add('own');

    expect(await ann.list()).toEqual([own]);
    const notFound = { statusCode: 404, message: 'Todo not found' };
    await ann.setDone(todo.id, true).expect(404, notFound);
    await ann.remove(todo.id).expect(404, notFound);

    expect(await bob.list()).toEqual([todo]);
    await bob.setDone(todo.id, true).expect(200);
    await bob.remove(todo.id).expect(204);
    expect(await ann.list()).toEqual([own]);
  });

  it('removes the todos of a removed user', async () => {
    const { id } = await as(await users.register()).add('goes too');
    await users.remove();
    const todos = app.get(DataSource).getRepository(TodoEntity);
    expect(await todos.findOneBy({ id })).toBeNull();
  });
});
