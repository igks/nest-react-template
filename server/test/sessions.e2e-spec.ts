import { createHash, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource, type Repository } from 'typeorm';
import { SessionEntity } from '../src/auth/session.entity.js';
import { SessionsService } from '../src/auth/sessions.service.js';
import { UserEntity } from '../src/users/user.entity.js';
import { UsersService } from '../src/users/users.service.js';
import { startE2eApp } from './support/e2e-app.js';

const day = 24 * 60 * 60 * 1000;

describe('sessions with MySQL', () => {
  let app: NestExpressApplication;
  let sessions: SessionsService;
  let rows: Repository<SessionEntity>;
  let userId: number;

  beforeAll(async () => {
    ({ app } = await startE2eApp());
    sessions = app.get(SessionsService);
    rows = app.get(DataSource).getRepository(SessionEntity);
    const email = `${randomUUID()}@example.test`;
    userId = (await app.get(UsersService).create(email, 'some-hash')).id;
  });

  afterAll(async () => {
    await app.get(DataSource).getRepository(UserEntity).delete(userId);
    await app?.close();
  });

  function expectDaysLeft(expiresAt: Date, days: number): void {
    const left = expiresAt.getTime() - Date.now();
    expect(Math.abs(left - days * day)).toBeLessThan(60_000);
  }

  async function rotated(token: string) {
    const result = await sessions.rotate(token);
    if (result.status !== 'rotated') {
      throw new Error(`Expected a new token, got ${result.status}`);
    }
    return result.session;
  }

  it('gives 256 random bits and stores only their hash', async () => {
    const { id, token, expiresAt } = await sessions.start(userId);
    const secret = token.split('.')[1]!;
    expect(Buffer.from(secret, 'base64url')).toHaveLength(32);

    const row = await rows.findOneByOrFail({ id });
    expect(row.tokenHash).toEqual(createHash('sha256').update(secret).digest());
    expect(JSON.stringify(row)).not.toContain(secret);
    expectDaysLeft(expiresAt, 7);
    expect(row.expiresAt).toEqual(expiresAt);
  });

  it('replaces the token on every use', async () => {
    const first = await sessions.start(userId);
    await rows.update(first.id, { expiresAt: new Date(Date.now() + day) });

    const second = await rotated(first.token);
    expect(second).toMatchObject({ id: first.id, userId });
    expect(second.token).not.toBe(first.token);
    expectDaysLeft(second.expiresAt, 7);

    expect((await rotated(second.token)).id).toBe(first.id);
  });

  it('ends the session when an old token is used again', async () => {
    const first = await sessions.start(userId);
    const second = await rotated(first.token);
    const third = await rotated(second.token);

    expect(await sessions.rotate(first.token)).toEqual({
      status: 'reused',
      userId,
      sessionId: first.id,
    });
    expect(await sessions.rotate(third.token)).toEqual({ status: 'invalid' });
  });

  it('lets only one of several simultaneous uses through', async () => {
    const { token } = await sessions.start(userId);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => sessions.rotate(token)),
    );
    const passed = results.filter(({ status }) => status === 'rotated');
    expect(passed.length).toBeLessThanOrEqual(1);
    expect(await sessions.rotate(token)).toEqual({ status: 'invalid' });
  });

  it('refuses a session that was idle too long', async () => {
    const { id, token } = await sessions.start(userId);
    await rows.update(id, { expiresAt: new Date(Date.now() - 1000) });
    expect(await sessions.rotate(token)).toEqual({ status: 'invalid' });
    expect(await rows.findOneBy({ id })).toBeNull();
  });

  it('never lasts longer than 30 days', async () => {
    const { id, token } = await sessions.start(userId);
    await rows.update(id, { createdAt: new Date(Date.now() - 28 * day) });
    expectDaysLeft((await rotated(token)).expiresAt, 2);
  });

  it.each(['', 'abc', 'abc.def', '🎉.é', `${randomUUID()}.${'A'.repeat(43)}`])(
    'refuses the made-up token "%s"',
    async (token) => {
      expect(await sessions.rotate(token)).toEqual({ status: 'invalid' });
    },
  );

  it('ends one session, the others, or all of them', async () => {
    const [a, b, c] = await Promise.all(
      [1, 2, 3].map(() => sessions.start(userId)),
    );
    await sessions.end(a!.token);
    expect(await sessions.rotate(a!.token)).toEqual({ status: 'invalid' });

    await sessions.endAllExcept(userId, b!.id);
    expect(await sessions.rotate(c!.token)).toEqual({ status: 'invalid' });
    const { token } = await rotated(b!.token);

    await sessions.endAll(userId);
    expect(await sessions.rotate(token)).toEqual({ status: 'invalid' });
  });

  it('removes expired sessions of the user at the next login', async () => {
    const { id } = await sessions.start(userId);
    await rows.update(id, { expiresAt: new Date(Date.now() - 1000) });
    await sessions.start(userId);
    expect(await rows.findOneBy({ id })).toBeNull();
  });
});
