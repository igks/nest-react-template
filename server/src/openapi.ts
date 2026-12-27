import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  DocumentBuilder,
  type OpenAPIObject,
  SwaggerModule,
} from '@nestjs/swagger';
import { docsSecurityHeaders } from './http/hardening.js';

export function createApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder().setTitle('API').addBearerAuth().build();
  return SwaggerModule.createDocument(app, config);
}

export function serveApiDocs(app: NestExpressApplication): void {
  app.use('/api/docs', docsSecurityHeaders());
  SwaggerModule.setup('api/docs', app, () => createApiDocument(app));
}
