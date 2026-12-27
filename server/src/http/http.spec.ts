import {
  Body,
  Controller,
  Get,
  InternalServerErrorException,
  Post,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { IsString } from 'class-validator';
import type { Response } from 'express';
import request from 'supertest';
import { type LogLine, startTestApp } from '../../test/support/test-app.js';

class NameDto {
  @IsString()
  name!: string;
}

@Controller('probe')
class ProbeController {
  @Get('crash')
  crash(): void {
    throw Object.assign(new Error('internal detail'), {
      code: 'E_PROBE',
      parameters: ['a-password-hash'],
      cause: new Error('root cause'),
    });
  }

  @Get('internal')
  internal(): void {
    throw new InternalServerErrorException('internal detail');
  }

  @Get('unavailable')
  unavailable(): void {
    throw new ServiceUnavailableException('Service unavailable');
  }

  @Get('partial')
  partial(@Res() response: Response): void {
    response.write('partial');
    throw new Error('too late');
  }

  @Get('slow')
  async slow(): Promise<string> {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return 'finished';
  }

  @Post()
  echo(@Body() body: NameDto): NameDto {
    return body;
  }
}

describe('HTTP basics', () => {
  let app: NestExpressApplication;
  let logs: LogLine[];

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ProbeController],
    }).compile();
    ({ app, logs } = await startTestApp(moduleRef));
    logs.length = 0;
  });

  afterEach(async () => {
    await app?.close();
  });

  const api = () => request(app.getHttpServer());

  // The line is written when the response closes, just after the client has it.
  async function requestLine(): Promise<LogLine> {
    for (let i = 0; i < 100; i++) {
      const line = logs.find(({ msg }) => msg === 'request');
      if (line) {
        return line;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error('No request was logged');
  }

  describe('errors', () => {
    const generic = { statusCode: 500, message: 'Internal server error' };

    it.each(['crash', 'internal'])(
      'hides the details of an unexpected error (%s)',
      async (path) => {
        await api().get(`/api/probe/${path}`).expect(500, generic);
      },
    );

    it('keeps the message of a deliberate 503', async () => {
      await api()
        .get('/api/probe/unavailable')
        .expect(503, { statusCode: 503, message: 'Service unavailable' });
    });

    it('lists invalid fields', async () => {
      await api()
        .post('/api/probe')
        .send({ name: 1 })
        .expect(400, {
          statusCode: 400,
          message: 'Validation failed',
          details: ['name must be a string'],
        });
    });

    it('does not repeat a malformed body', async () => {
      await api()
        .post('/api/probe')
        .type('json')
        .send('{"password":"hunter2')
        .expect(400, { statusCode: 400, message: 'Invalid JSON' });
    });

    it.each(['/api/nothing', '/nothing', '/api/%FF'])(
      'uses the same format for the unknown path %s',
      async (path) => {
        const { status, body } = await api().get(path);
        expect(body).toEqual({
          statusCode: status,
          message: expect.any(String),
        });
        expect([400, 404]).toContain(status);
      },
    );

    it('refuses a path outside /api before reading the body', async () => {
      await api()
        .post('/apiary')
        .type('json')
        .send('{')
        .expect(404, { statusCode: 404, message: 'Not found' });
    });

    it('cuts the connection when a response has already started', async () => {
      await expect(api().get('/api/probe/partial')).rejects.toThrow(
        /aborted|socket hang up/,
      );
    });
  });

  describe('logs', () => {
    it('logs an unexpected error in full, with the request ID', async () => {
      const response = await api().get('/api/probe/crash');

      const line = logs.find(({ level }) => level === 'error');
      expect(line).toMatchObject({
        requestId: response.headers['x-request-id'],
        err: {
          message: 'internal detail',
          code: 'E_PROBE',
          stack: expect.stringContaining('crash'),
          cause: { message: 'root cause' },
        },
      });
      expect(JSON.stringify(logs)).not.toContain('a-password-hash');
    });

    it('logs a request without its headers, query or body', async () => {
      const response = await api()
        .post('/api/probe?token=in-query')
        .set('Authorization', 'Bearer in-header')
        .set('Cookie', 'session=in-cookie')
        .set('X-Request-Id', 'chosen-by-client')
        .send({ name: 'in-body' })
        .expect(201);

      const line = await requestLine();
      expect(line).toMatchObject({
        level: 'info',
        requestId: response.headers['x-request-id'],
        method: 'POST',
        path: '/api/probe',
        status: 201,
        durationMs: expect.any(Number),
      });
      expect(JSON.stringify(logs)).not.toMatch(
        /in-query|in-header|in-cookie|in-body|chosen-by-client/,
      );
    });

    it('keeps the request ID after a body has been read', async () => {
      const response = await api().post('/api/probe').send({ name: 1 });
      expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
      expect((await requestLine()).requestId).toBe(
        response.headers['x-request-id'],
      );
    });
  });

  it('finishes an open request on shutdown and takes no new ones', async () => {
    await app.listen(0, '127.0.0.1');
    const url = `${await app.getUrl()}/api/probe/slow`;
    const open = fetch(url);
    await new Promise((resolve) => setTimeout(resolve, 100));

    const closed = app.close();
    await new Promise((resolve) => setTimeout(resolve, 50));
    await expect(request(url).get('')).rejects.toThrow('ECONNREFUSED');

    const response = await open;
    expect(await response.text()).toBe('finished');
    await closed;
  });

  describe('hardening', () => {
    it.each(['/api/probe/unavailable', '/nothing'])(
      'sends security headers for %s',
      async (path) => {
        const { headers } = await api().get(path);
        expect(headers).toMatchObject({
          'content-security-policy':
            "default-src 'none';frame-ancestors 'none'",
          'x-content-type-options': 'nosniff',
          'strict-transport-security': expect.stringContaining('max-age='),
        });
        expect(headers).not.toHaveProperty('x-powered-by');
      },
    );

    it('does not allow other origins', async () => {
      const { headers } = await api()
        .options('/api/probe')
        .set('Origin', 'https://other.example')
        .set('Access-Control-Request-Method', 'POST');
      expect(Object.keys(headers).join()).not.toContain('access-control');
    });

    it('refuses an unknown field', async () => {
      const response = await api()
        .post('/api/probe')
        .send({ name: 'a', admin: true })
        .expect(400);
      expect(response.body.details).toEqual([
        'property admin should not exist',
      ]);
    });

    it('refuses an oversized body', async () => {
      await api()
        .post('/api/probe')
        .send({ name: 'a'.repeat(17 * 1024) })
        .expect(413, { statusCode: 413, message: 'request entity too large' });
    });

    it('refuses a body that is not JSON', async () => {
      await api().post('/api/probe').type('form').send('name=a').expect(400);
    });

    it('limits how long a request may take to arrive', () => {
      expect(app.getHttpServer()).toMatchObject({
        headersTimeout: 10_000,
        requestTimeout: 30_000,
      });
    });

    describe('rate limit', () => {
      // Nginx sets X-Forwarded-For; here the test client is the local proxy.
      const from = (forwardedFor: string) =>
        api()
          .get('/api/probe/unavailable')
          .set('X-Forwarded-For', forwardedFor);

      async function useUp(forwardedFor: string): Promise<void> {
        for (let i = 0; i < 6; i++) {
          await Promise.all(
            Array.from({ length: 50 }, () => from(forwardedFor).expect(503)),
          );
        }
      }

      it('answers 429 to one client and still serves the others', async () => {
        await useUp('203.0.113.1');

        const limited = await from('203.0.113.1').expect(429, {
          statusCode: 429,
          message: 'Too many requests',
        });
        expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
        // An address the client made up comes before the one its proxy saw.
        await from('198.51.100.7, 203.0.113.1').expect(429);
        await from('203.0.113.2').expect(503);
      });

      it('counts a whole IPv6 /64 as one client', async () => {
        await useUp('2001:db8:0:1::1');
        await from('2001:db8:0:1:ffff::2').expect(429);
        await from('2001:db8:0:2::1').expect(503);
      });

      it('ignores X-Forwarded-For from other machines', () => {
        const trusts = app.getHttpAdapter().getInstance().get('trust proxy fn');
        expect(trusts('127.0.0.1', 0)).toBe(true);
        expect(trusts('::1', 0)).toBe(true);
        expect(trusts('10.0.0.5', 0)).toBe(false);
        expect(trusts('203.0.113.1', 0)).toBe(false);
      });
    });
  });
});
