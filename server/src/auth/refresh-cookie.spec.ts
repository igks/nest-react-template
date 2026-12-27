import express from 'express';
import request from 'supertest';
import type { AppConfig } from '../config/app-config.js';
import { RefreshCookie } from './refresh-cookie.js';

const expiresAt = new Date('2030-01-02T03:04:05.000Z');

function serverFor(appOrigin: string) {
  const cookie = new RefreshCookie({ appOrigin } as AppConfig);
  const app = express();
  app.get('/set', (_request, response) => {
    cookie.set(response, 'some-token', expiresAt);
    response.end();
  });
  app.get('/clear', (_request, response) => {
    cookie.clear(response);
    response.end();
  });
  app.get('/read', (request, response) => {
    response.json({ token: cookie.read(request) ?? null });
  });
  return request(app);
}

describe('refresh cookie', () => {
  it('is locked down on an https origin', async () => {
    const response = await serverFor('https://app.example').get('/set');
    expect(response.headers['set-cookie']).toEqual([
      '__Secure-refresh=some-token; Path=/api/auth; Expires=Wed, 02 Jan 2030 03:04:05 GMT; HttpOnly; Secure; SameSite=Strict',
    ]);
  });

  it('has another name and no Secure on a local http origin', async () => {
    const response = await serverFor('http://127.0.0.1:5000').get('/set');
    expect(response.headers['set-cookie']).toEqual([
      'refresh=some-token; Path=/api/auth; Expires=Wed, 02 Jan 2030 03:04:05 GMT; HttpOnly; SameSite=Strict',
    ]);
  });

  it('is removed with the same attributes', async () => {
    const response = await serverFor('https://app.example').get('/clear');
    expect(response.headers['set-cookie']).toEqual([
      '__Secure-refresh=; Path=/api/auth; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=Strict',
    ]);
  });

  it('is read by its own name only', async () => {
    const server = serverFor('https://app.example');
    const read = (cookie: string) => server.get('/read').set('Cookie', cookie);
    await read('a=b; __Secure-refresh=some-token').expect({
      token: 'some-token',
    });
    await read('refresh=some-token').expect({ token: null });
    await server.get('/read').expect({ token: null });
  });
});
