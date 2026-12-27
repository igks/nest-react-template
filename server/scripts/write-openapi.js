// Writes the OpenAPI document of the built API to the given file. In preview
// mode Nest creates no providers, so this needs neither settings nor MySQL.
import 'reflect-metadata';
import { writeFileSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../dist/app.module.js';
import { createApiDocument } from '../dist/openapi.js';

const file = process.argv[2];
if (!file) {
  throw new Error('Usage: node scripts/write-openapi.js <file>');
}
const app = await NestFactory.create(AppModule, {
  preview: true,
  logger: ['error'],
});
app.setGlobalPrefix('api');
writeFileSync(file, JSON.stringify(createApiDocument(app), null, 2));
await app.close();
