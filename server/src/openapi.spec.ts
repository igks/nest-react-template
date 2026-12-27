import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { startTestApp } from '../test/support/test-app.js';
import type { NodeEnv } from './config/app-config.js';

describe('API docs page', () => {
  let app: NestExpressApplication;

  async function start(nodeEnv: NodeEnv): Promise<void> {
    const moduleRef = await Test.createTestingModule({}).compile();
    ({ app } = await startTestApp(moduleRef, nodeEnv));
  }

  afterEach(async () => {
    await app?.close();
  });

  const get = (path: string) => request(app.getHttpServer()).get(path);

  it('works in development, under a policy without inline scripts', async () => {
    await start('development');
    const page = await get('/api/docs').expect(200);
    expect(page.headers['content-security-policy']).toContain(
      "default-src 'self'",
    );
    expect(page.text).toContain('swagger-ui');
    expect(page.text).not.toMatch(/<script(?![^>]*\ssrc=)[^>]*>/);
    await get('/api/docs-json').expect(200);
  });

  it.each(['/api/docs', '/api/docs/', '/api/docs-json', '/api/docs-yaml'])(
    'does not exist in production (%s)',
    async (path) => {
      await start('production');
      await get(path).expect(404);
    },
  );
});
