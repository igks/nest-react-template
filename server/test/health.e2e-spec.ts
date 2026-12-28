import { rmSync } from 'node:fs';
import { connect, createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { AppConfig } from '../src/config/app-config.js';
import { loadAppConfig } from '../src/config/load-config.js';
import { loginHeaders } from './support/login-headers.js';
import { startTestApp } from './support/test-app.js';

// Stands between the API and MySQL, so a test can "stop" the database without
// touching the real one.
class DatabaseProxy {
  readonly socketPath = join(tmpdir(), `mysql-proxy-${process.pid}.sock`);
  private server?: Server;
  private readonly sockets = new Set<Socket>();

  constructor(private readonly target: AppConfig['database']['connection']) {}

  async start(): Promise<void> {
    const server = createServer((client) => {
      const upstream =
        'socketPath' in this.target
          ? connect(this.target.socketPath)
          : connect(this.target.port, this.target.host);
      for (const [from, to] of [
        [client, upstream],
        [upstream, client],
      ] as const) {
        this.sockets.add(from);
        from.on('error', () => to.destroy());
        from.on('close', () => {
          this.sockets.delete(from);
          to.destroy();
        });
        from.pipe(to);
      }
    });
    this.server = server;
    await new Promise<void>((done) => server.listen(this.socketPath, done));
  }

  async stop(): Promise<void> {
    const closed = new Promise((done) => this.server?.close(done));
    this.sockets.forEach((socket) => socket.destroy());
    await closed;
    rmSync(this.socketPath, { force: true });
  }
}

describe('a stopped database', () => {
  let app: NestExpressApplication;
  let proxy: DatabaseProxy;

  beforeAll(async () => {
    const config = loadAppConfig();
    proxy = new DatabaseProxy(config.database.connection);
    await proxy.start();
    const connection = { socketPath: proxy.socketPath };
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AppConfig)
      .useValue({ ...config, database: { ...config.database, connection } })
      .compile();
    ({ app } = await startTestApp(moduleRef));
  });

  afterAll(async () => {
    await app?.close();
    await proxy.stop();
  });

  it('makes the API not ready until it is back', async () => {
    const get = (path: string) =>
      request(app.getHttpServer()).get(`/api/${path}`);
    await get('health/ready').expect(200, { status: 'ok' });

    await proxy.stop();
    await get('health/ready').expect(503, {
      statusCode: 503,
      message: 'Service unavailable',
    });
    await get('health/live').expect(200, { status: 'ok' });
    await get('auth/me')
      .set(await loginHeaders(app, 1))
      .expect(500, { statusCode: 500, message: 'Internal server error' });

    await proxy.start();
    await get('health/ready').expect(200, { status: 'ok' });
  });
});
