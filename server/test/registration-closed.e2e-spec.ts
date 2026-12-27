import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { startE2eApp } from './support/e2e-app.js';
import { TestUsers } from './support/test-users.js';

describe('REGISTRATION_ENABLED=false', () => {
  let app: NestExpressApplication;
  const users = new TestUsers(() => app);

  beforeAll(async () => {
    ({ app } = await startE2eApp({ registrationEnabled: false }));
  });

  afterAll(async () => {
    await users.remove();
    await app?.close();
  });

  it('refuses new accounts', async () => {
    await users
      .browser()
      .post('/api/auth/register')
      .send({ email: users.newEmail(), password: randomUUID() })
      .expect(403, { statusCode: 403, message: 'Registration is closed' });
  });
});
