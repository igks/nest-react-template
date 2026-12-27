import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import { setPassword } from '../src/commands/set-password.js';
import { startE2eApp } from './support/e2e-app.js';
import { TestUsers } from './support/test-users.js';

describe('user:set-password with MySQL', () => {
  let app: NestExpressApplication;
  const users = new TestUsers(() => app);

  beforeAll(async () => {
    ({ app } = await startE2eApp());
  });

  afterAll(async () => {
    await users.remove();
    await app?.close();
  });

  function run(email: string, ...passwords: string[]): Promise<void> {
    return setPassword(app.get(DataSource), {
      ask: async () => email,
      askHidden: async () => passwords.shift() ?? '',
    });
  }

  const login = (email: string, password: string) =>
    users.browser().post('/api/auth/login').send({ email, password });

  it('sets the password and ends all sessions of that user only', async () => {
    const user = await users.register();
    const other = await users.register();
    const password = randomUUID();

    await run(user.email.toUpperCase(), password, password);

    await user.browser.post('/api/auth/refresh').expect(401);
    await login(user.email, user.password).expect(401);
    await login(user.email, password).expect(200);
    await other.browser.post('/api/auth/refresh').expect(200);
    await login(other.email, other.password).expect(200);
  });

  it.each([
    ['an unknown email', 'nobody@example.test', ['kvmwqzrtbnxy'], 'No account'],
    ['a common password', undefined, ['qwerty123456'], 'too common'],
    ['a short password', undefined, ['short'], '12 to 128'],
    [
      'two different passwords',
      undefined,
      ['kvmwqzrtbnxy', 'kvmwqzrtbnxz'],
      'not the same',
    ],
  ])('changes nothing for %s', async (_case, email, passwords, message) => {
    const user = await users.register();
    await expect(run(email ?? user.email, ...passwords)).rejects.toThrow(
      message,
    );
    await user.browser.post('/api/auth/refresh').expect(200);
    await login(user.email, user.password).expect(200);
  });
});
