import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './app-setup.js';
import { AppConfig } from './config/app-config.js';
import { createLogger } from './logging/logger.js';
import { NestLogger } from './logging/nest-logger.js';

const logger = createLogger();
const app = await NestFactory.create<NestExpressApplication>(AppModule, {
  logger: new NestLogger(logger),
  bodyParser: false,
});
const { nodeEnv, host, port } = app.get(AppConfig);
configureApp(app, logger, nodeEnv);
app.enableShutdownHooks();
await app.listen(port, host);
