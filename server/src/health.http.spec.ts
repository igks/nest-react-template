import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { startTestApp } from '../test/support/test-app.js';
import { HealthController } from './health.controller.js';

describe('GET /api/health', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
    }).compile();
    ({ app } = await startTestApp(moduleRef));
  });

  afterAll(async () => {
    await app?.close();
  });

  it('reports that the API is up', async () => {
    await request(app.getHttpServer())
      .get('/api/health')
      .expect(200, { status: 'ok' });
  });
});
