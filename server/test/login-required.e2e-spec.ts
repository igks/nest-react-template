import { Controller, Get } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { createApiDocument } from '../src/openapi.js';
import { loginHeaders } from './support/login-headers.js';
import { AccessTokens } from '../src/auth/access-tokens.js';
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
    await get()
      .set(await loginHeaders(app, 1))
      .expect(200);
  });

  it('leaves only the listed routes to a temporary password', async () => {
    const accessToken = await app.get(AccessTokens).issue(1, true);
    const headers = {
      ...pageHeaders(app),
      Authorization: `Bearer ${accessToken}`,
    };
    const publicRoutes = [
      'live',
      'ready',
      'forgot-password',
      'login',
      'register',
      'registration',
      'registration-link',
      'refresh',
      'reset-password',
    ];
    const open: string[] = [];
    const { paths } = createApiDocument(app);
    for (const [path, operations] of Object.entries(paths)) {
      if (publicRoutes.some((name) => path.endsWith(`/${name}`))) {
        continue;
      }
      for (const method of Object.keys(operations)) {
        const { status, body } = await request(app.getHttpServer())
          [method as 'get'](path.replace('{id}', '0'))
          .set(headers);
        if (status === 403) {
          expect(body.message).toBe('Change your password first');
        } else {
          open.push(`${method} ${path}`);
        }
      }
    }
    expect(open.sort()).toEqual([
      'post /api/auth/change-password',
      'post /api/auth/logout',
      'post /api/auth/logout-all',
    ]);
    await request(app.getHttpServer())
      .get('/api/probe')
      .set(headers)
      .expect(403);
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
      'get /api/auth/registration',
      'get /api/health/live',
      'get /api/health/ready',
      'post /api/auth/forgot-password',
      'post /api/auth/login',
      'post /api/auth/register',
      'post /api/auth/registration-link',
      'post /api/auth/reset-password',
    ]);
  });
});
