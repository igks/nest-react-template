import { Controller, Get } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { AccessTokens } from '../src/auth/access-tokens.js';
import { createApiDocument } from '../src/openapi.js';
import { pageHeaders } from './support/page-headers.js';
import { startTestApp } from './support/test-app.js';

@Controller('probe')
class ProbeController {
  @Get()
  read(): string {
    return 'read';
  }
}

describe('login by default', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ProbeController],
    }).compile();
    ({ app } = await startTestApp(moduleRef));
    await app.get(DataSource).runMigrations();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('protects a route that says nothing about login', async () => {
    const get = () => request(app.getHttpServer()).get('/api/probe');
    await get().expect(401, { statusCode: 401, message: 'Login required' });
    const accessToken = await app.get(AccessTokens).issue(1);
    await get().set('Authorization', `Bearer ${accessToken}`).expect(200);
  });

  it('leaves only the listed routes open', async () => {
    const open: string[] = [];
    const { paths } = createApiDocument(app);
    for (const [path, operations] of Object.entries(paths)) {
      for (const method of Object.keys(operations)) {
        const { status } = await request(app.getHttpServer())
          [method as 'get'](path.replace('{id}', '0'))
          .set(pageHeaders(app));
        if (status !== 401) {
          open.push(`${method} ${path}`);
        }
      }
    }
    expect(open.sort()).toEqual([
      'delete /api/todos/{id}',
      'get /api/health/live',
      'get /api/health/ready',
      'get /api/todos',
      'patch /api/todos/{id}',
      'post /api/auth/login',
      'post /api/auth/register',
      'post /api/todos',
    ]);
  });
});
