import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app-setup.js';
import { AppConfig } from './config/app-config.js';

const app = await NestFactory.create(AppModule);
configureApp(app);
app.enableShutdownHooks();
const { host, port } = app.get(AppConfig);
await app.listen(port, host);
