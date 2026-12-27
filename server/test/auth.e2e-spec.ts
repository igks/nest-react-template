import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { verify } from '@node-rs/argon2';
import request from 'supertest';
import { DataSource, Like, type Repository } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { UserEntity } from '../src/users/user.entity.js';
import { type LogLine, startTestApp } from './support/test-app.js';

describe('/api/auth with MySQL', () => {
  const run = randomUUID();
  let count = 0;
  let app: NestExpressApplication;
  let logs: LogLine[];
  let users: Repository<UserEntity>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    ({ app, logs } = await startTestApp(moduleRef));
    await app.get(DataSource).runMigrations();
    users = app.get(DataSource).getRepository(UserEntity);
  });

  afterAll(async () => {
    await users?.delete({ email: Like(`%${run}%`) });
    await app?.close();
  });

  const newEmail = () => `user-${++count}.${run}@example.test`;

  const register = (body: object) =>
    request(app.getHttpServer()).post('/api/auth/register').send(body);

  describe('register', () => {
    it('creates an account with a hashed password', async () => {
      const email = newEmail();
      const password = randomUUID();

      const response = await register({ email, password }).expect(201);

      expect(response.text).toBe('');
      expect(response.get('Set-Cookie')).toBeUndefined();
      const user = await users.findOneByOrFail({ email });
      expect(user.passwordHash).toMatch(/^\$argon2id\$/);
      expect(await verify(user.passwordHash, password)).toBe(true);
      const age = Date.now() - user.createdAt.getTime();
      expect(Math.abs(age)).toBeLessThan(60_000);
      expect(user.updatedAt).toEqual(user.createdAt);
      expect(user).toMatchObject({ createdBy: null, updatedBy: null });
      const logged = JSON.stringify(logs);
      expect(logged).not.toContain(email);
      expect(logged).not.toContain(password);
    });

    it('stores the email in lower case without spaces around it', async () => {
      const email = newEmail();
      await register({
        email: ` ${email.toUpperCase()} `,
        password: randomUUID(),
      }).expect(201);
      expect(await users.countBy({ email })).toBe(1);
    });

    it('refuses the same email in other letter case', async () => {
      const email = newEmail();
      await register({ email, password: randomUUID() }).expect(201);
      const { passwordHash } = await users.findOneByOrFail({ email });

      await register({
        email: email.toUpperCase(),
        password: randomUUID(),
      }).expect(409, {
        statusCode: 409,
        message: 'This email already has an account',
      });

      expect((await users.findOneByOrFail({ email })).passwordHash).toBe(
        passwordHash,
      );
    });

    it('creates one account when the same email registers twice at once', async () => {
      const email = newEmail();
      const responses = await Promise.all(
        [1, 2].map(() => register({ email, password: randomUUID() })),
      );
      expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
      expect(await users.countBy({ email })).toBe(1);
    });

    it('keeps emails apart that differ only in an accent', async () => {
      const name = newEmail();
      await register({ email: `rene.${name}`, password: randomUUID() }).expect(
        201,
      );
      await register({ email: `rené.${name}`, password: randomUUID() }).expect(
        201,
      );
    });

    it.each([
      ['12 characters', 'kvmwqzrtbnxy'],
      ['128 characters', 'kv'.repeat(64)],
      ['128 emoji', '🎉🦊'.repeat(64)],
      ['spaces and symbols', '  two  words \t"\'<>'],
    ])('accepts a password of %s', async (_case, password) => {
      const email = newEmail();
      await register({ email, password }).expect(201);
      const { passwordHash } = await users.findOneByOrFail({ email });
      expect(await verify(passwordHash, password)).toBe(true);
    });

    it.each([
      ['a password of 11 characters', { password: 'kvmwqzrtbnx' }],
      ['a password of 129 characters', { password: 'k'.repeat(129) }],
      ['a common password', { password: '123456789012' }],
      ['a common password in capitals', { password: 'QWERTY123456' }],
      ['no password', { password: undefined }],
      ['a password that is not text', { password: 123456789012 }],
      ['no email', { email: undefined }],
      ['an invalid email', { email: `not-an-email-${run}` }],
      ['an email that is not text', { email: [`list.${run}@example.test`] }],
      ['an unknown field', { admin: true }],
    ])('refuses %s', async (_case, changes) => {
      const before = await users.countBy({ email: Like(`%${run}%`) });
      const body = { email: newEmail(), password: randomUUID(), ...changes };
      const response = await register(body).expect(400);
      expect(response.body).toMatchObject({ message: 'Validation failed' });
      expect(await users.countBy({ email: Like(`%${run}%`) })).toBe(before);
    });
  });
});
