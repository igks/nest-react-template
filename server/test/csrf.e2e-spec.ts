import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppConfig } from '../src/config/app-config.js';
import { startE2eApp } from './support/e2e-app.js';
import { TestUsers } from './support/test-users.js';

describe('CSRF protection with MySQL', () => {
  let app: NestExpressApplication;
  let origin: string;
  const users = new TestUsers(() => app);

  beforeAll(async () => {
    ({ app } = await startE2eApp());
    origin = app.get(AppConfig).appOrigin;
  });

  afterAll(async () => {
    await users.remove();
    await app?.close();
  });

  const refused = { statusCode: 403, message: 'Request from another site' };

  describe.each([
    'register',
    'login',
    'refresh',
    'logout',
    'logout-all',
    'change-password',
  ])('POST %s', (path) => {
    it.each([
      ['no headers', {}],
      ['another origin', { Origin: 'https://other.example', 'X-CSRF': '1' }],
      ['a similar origin', { Origin: '{origin}.other.example', 'X-CSRF': '1' }],
      ['the origin "null"', { Origin: 'null', 'X-CSRF': '1' }],
      ['no origin', { 'X-CSRF': '1' }],
      ['no custom header', { Origin: '{origin}' }],
    ])('refuses %s', async (_case, headers: Record<string, string>) => {
      const { accessToken } = await users.register();
      const response = await request(app.getHttpServer())
        .post(`/api/auth/${path}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .set({
          ...headers,
          ...(headers.Origin && {
            Origin: headers.Origin.replace('{origin}', origin),
          }),
        })
        .expect(403, refused);
      expect(response.get('Set-Cookie')).toBeUndefined();
    });
  });

  it('leaves the session alone when it refuses a request', async () => {
    const { browser } = await users.register();
    for (const path of ['refresh', 'logout']) {
      await browser
        .post(`/api/auth/${path}`)
        .set('Origin', 'https://other.example')
        .expect(403, refused);
    }
    await browser.post('/api/auth/refresh').expect(200);
  });

  it('does not accept the cookie in place of an access token', async () => {
    const { browser } = await users.register();
    await browser.get('/api/auth/me').expect(401);
  });
});
