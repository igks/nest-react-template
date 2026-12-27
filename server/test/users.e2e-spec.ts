import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import { UserEntity } from '../src/users/user.entity.js';
import { UsersService } from '../src/users/users.service.js';
import { startE2eApp } from './support/e2e-app.js';

describe('users with MySQL', () => {
  let app: NestExpressApplication;
  let users: UsersService;
  const created: number[] = [];

  beforeAll(async () => {
    ({ app } = await startE2eApp());
    users = app.get(UsersService);
  });

  afterAll(async () => {
    if (created.length > 0) {
      await app.get(DataSource).getRepository(UserEntity).delete(created);
    }
    await app?.close();
  });

  async function create(email: string): Promise<UserEntity> {
    const user = await users.create(email, 'some-hash');
    created.push(user.id);
    return user;
  }

  it('stores the normalised email and the creation time', async () => {
    const name = randomUUID();
    const user = await create(` Ann.${name}@Example.TEST `);
    expect(user.email).toBe(`ann.${name}@example.test`);
    const age = Date.now() - user.createdAt.getTime();
    expect(Math.abs(age)).toBeLessThan(60_000);
    expect(await users.findByEmail(`ANN.${name}@example.test`)).toEqual(user);
  });

  it('refuses the same email in another spelling', async () => {
    const name = randomUUID();
    await create(`${name}@example.test`);
    await expect(
      users.create(`${name.toUpperCase()}@Example.test`, 'some-hash'),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('keeps accounts apart that differ only in an accent', async () => {
    const name = randomUUID();
    const plain = await create(`rene.${name}@example.test`);
    const accent = await create(`rené.${name}@example.test`);
    expect(accent.id).not.toBe(plain.id);
    expect(await users.findByEmail(plain.email)).toEqual(plain);
  });
});
