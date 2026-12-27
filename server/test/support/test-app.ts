import type { NestExpressApplication } from '@nestjs/platform-express';
import type { TestingModule } from '@nestjs/testing';
import { configureApp } from '../../src/app-setup.js';
import type { NodeEnv } from '../../src/config/app-config.js';
import { createLogger } from '../../src/logging/logger.js';
import { NestLogger } from '../../src/logging/nest-logger.js';

export type LogLine = Record<string, unknown> & { level: string; msg: string };

export interface TestApp {
  app: NestExpressApplication;
  // Everything the app has logged so far.
  logs: LogLine[];
}

// The same setup as main.ts, with the log kept in memory.
export async function startTestApp(
  moduleRef: TestingModule,
  nodeEnv: NodeEnv = 'test',
): Promise<TestApp> {
  const logs: LogLine[] = [];
  const logger = createLogger({ write: (line) => logs.push(JSON.parse(line)) });
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    logger: new NestLogger(logger),
    bodyParser: false,
  });
  configureApp(app, logger, nodeEnv);
  await app.init();
  return { app, logs };
}
