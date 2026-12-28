import { randomUUID } from 'node:crypto';
import { jest } from '@jest/globals';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource, Like, type Repository } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { PasswordResetsService } from '../src/password-resets/password-resets.service.js';
import { SessionEntity } from '../src/sessions/session.entity.js';
import { setPassword } from '../src/users/set-password.js';
import { UserEntity } from '../src/users/user.entity.js';
import { pageHeaders } from './support/page-headers.js';
import { startTestApp } from './support/test-app.js';

describe('the command that sets a password', () => {
  const run = randomUUID();
  const oldPassword = `old ${run}`;
  const newPassword = `new ${run}`;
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

  const login = (email: string, password: string) =>
    post('login').send({ email, password });

  async function register() {
    const email = `recovery-${++count}.${run}@example.test`;
    const response = await post('register')
      .send({ email, password: oldPassword })
      .expect(201);
    const [cookie] = response.get('Set-Cookie') ?? [];
    const { id } = await users.findOneByOrFail({ email });
    return { id, email, cookie: cookie!.split(';')[0]! };
  }

  const answers = (...typed: string[]) =>
    jest.fn<(question: string) => Promise<string>>(
      async () => typed.shift() ?? '',
    );

  async function expectUnchanged(email: string, id: number) {
    expect(await sessions.countBy({ userId: id })).toBe(1);
    await login(email, oldPassword).expect(200);
  }

  it('changes the password and ends all sessions of that account', async () => {
    const account = await register();
    const other = await register();
    await login(account.email, oldPassword).expect(200);
    expect(await sessions.countBy({ userId: account.id })).toBe(2);

    const ask = answers(newPassword, newPassword);
    await setPassword([` ${account.email.toUpperCase()} `], ask);

    expect(ask).toHaveBeenCalledTimes(2);
    expect(await sessions.countBy({ userId: account.id })).toBe(0);
    await post('refresh').set('Cookie', account.cookie).expect(401);
    await login(account.email, oldPassword).expect(401);
    const response = await login(account.email, newPassword).expect(200);
    expect(response.body.mustChangePassword).toBe(true);
    const { updatedBy } = await users.findOneByOrFail({ id: account.id });
    expect(updatedBy).toBeNull();
    await expectUnchanged(other.email, other.id);
  });

  it('ends the open reset links of that account and no others', async () => {
    const account = await register();
    const other = await register();
    const token = await links.create(account.id);
    const others = await links.create(other.id);

    await setPassword([account.email], answers(newPassword, newPassword));

    expect(await links.findUserId(token)).toBeUndefined();
    expect(await links.findUserId(others)).toBe(other.id);
  });

  it('keeps the open reset links when the password is refused', async () => {
    const { id, email } = await register();
    const token = await links.create(id);
    await expect(
      setPassword([email], answers('short', 'short')),
    ).rejects.toThrow(/12 characters/);
    expect(await links.findUserId(token)).toBe(id);
  });

  it('makes the user replace the password before anything else', async () => {
    const { email } = await register();
    await setPassword([email], answers(newPassword, newPassword));
    const { body, headers } = await login(email, newPassword).expect(200);
    const cookie = headers['set-cookie']![0]!.split(';')[0]!;
    const account = (accessToken: string) =>
      request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${accessToken}`);
    const change = (password: string) =>
      post('change-password')
        .set('Authorization', `Bearer ${body.accessToken}`)
        .set('Cookie', cookie)
        .send({ currentPassword: newPassword, newPassword: password });
    await account(body.accessToken).expect(403, {
      statusCode: 403,
      message: 'Change your password first',
    });
    await change(newPassword).expect(400);

    await change(oldPassword).expect(204);

    const refreshed = await post('refresh').set('Cookie', cookie).expect(200);
    expect(refreshed.body.mustChangePassword).toBe(false);
    await account(refreshed.body.accessToken).expect(200);
    await login(email, newPassword).expect(401);
    const again = await login(email, oldPassword).expect(200);
    expect(again.body.mustChangePassword).toBe(false);
  });

  it('keeps asking after a refresh', async () => {
    const { email } = await register();
    await setPassword([email], answers(newPassword, newPassword));
    const { headers } = await login(email, newPassword).expect(200);
    const cookie = headers['set-cookie']![0]!.split(';')[0]!;
    const { body } = await post('refresh').set('Cookie', cookie).expect(200);
    expect(body.mustChangePassword).toBe(true);
  });

  it('gives a password that works for 24 hours, until a new one is set', async () => {
    const { id, email } = await register();
    const expiresAt = await setPassword(
      [email],
      answers(newPassword, newPassword),
    );
    const hours = (expiresAt.getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThanOrEqual(24);

    await users.update({ id }, { temporaryPasswordExpiresAt: new Date() });
    await login(email, newPassword).expect(401, {
      statusCode: 401,
      message: 'This temporary password has expired. Ask for a new one.',
    });
    await login(email, 'a wrong password').expect(401, {
      statusCode: 401,
      message: 'Wrong email or password',
    });
    expect(await sessions.countBy({ userId: id })).toBe(0);

    await setPassword([email], answers(newPassword, newPassword));
    await login(email, newPassword).expect(200);
  });

  it('refuses an unknown email before asking for a password', async () => {
    const ask = answers();
    await expect(
      setPassword([`nobody.${run}@example.test`], ask),
    ).rejects.toThrow('No account has this email');
    expect(ask).not.toHaveBeenCalled();
  });

  it.each([
    ['too short', 'short', /12 characters/],
    ['too long', 'a'.repeat(129), /128 characters/],
    ['too common', 'password1234', /too common/],
  ])('refuses a password that is %s', async (_case, password, reason) => {
    const { email, id } = await register();
    await expect(
      setPassword([email], answers(password, password)),
    ).rejects.toThrow(reason);
    await expectUnchanged(email, id);
  });

  it('refuses two different passwords', async () => {
    const { email, id } = await register();
    await expect(
      setPassword([email], answers(newPassword, `${newPassword}!`)),
    ).rejects.toThrow('The passwords are not the same');
    await expectUnchanged(email, id);
  });

  it.each([
    ['after the email', (email: string) => [email, newPassword]],
    ['before the email', (email: string) => [newPassword, email]],
    ['as an option', (email: string) => [email, `--password=${newPassword}`]],
  ])('refuses a password given %s', async (_case, args) => {
    const { email, id } = await register();
    const ask = answers(newPassword, newPassword);
    const error: Error = await setPassword(args(email), ask).then(
      () => new Error('not refused'),
      (cause) => cause,
    );
    expect(error.message).toContain('Give only the email');
    expect(error.message).not.toContain(newPassword);
    expect(ask).not.toHaveBeenCalled();
    await expectUnchanged(email, id);
  });

  it.each([[[]], [['--help']]])('needs an email, not %j', async (args) => {
    await expect(setPassword(args, answers())).rejects.toThrow(
      'Give only the email',
    );
  });
});
