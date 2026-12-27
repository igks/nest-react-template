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

    it('does not reach the error page of Express outside /api', async () => {
      await api()
        .post('/apiary')
        .type('json')
        .send('{')
        .expect(404, { statusCode: 404, message: 'Not found' });
    });

    it('cuts the connection when a response has already started', async () => {
      await expect(api().get('/api/probe/partial')).rejects.toThrow('aborted');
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
});
