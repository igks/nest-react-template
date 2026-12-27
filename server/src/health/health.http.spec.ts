import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { startTestApp } from '../../test/support/test-app.js';
import { HealthController } from './health.controller.js';

describe('/api/health', () => {
  let app: NestExpressApplication;
  let answer: () => Promise<unknown>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: DataSource, useValue: { query: () => answer() } }],
    }).compile();
    ({ app } = await startTestApp(moduleRef));
  });

  afterAll(async () => {
    await app?.close();
  });

  const get = (path: string) =>
    request(app.getHttpServer()).get(`/api/health/${path}`);

  it('is live and ready when MySQL answers', async () => {
    answer = () => Promise.resolve([]);
    await get('live').expect(200, { status: 'ok' });
    await get('ready').expect(200, { status: 'ok' });
  });

  it.each([
    ['refuses', () => Promise.reject(new Error('connect ECONNREFUSED'))],
    ['does not answer', () => new Promise(() => {})],
  ])('is live but not ready when MySQL %s', async (_case, query) => {
    answer = query;
    await get('live').expect(200, { status: 'ok' });
    await get('ready').expect(503, {
      statusCode: 503,
      message: 'Service unavailable',
    });
  });
});
