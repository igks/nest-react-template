import type { INestApplication } from '@nestjs/common';
import { AppConfig } from '../../src/config/app-config.js';

export function pageHeaders(app: INestApplication): Record<string, string> {
  return { Origin: app.get(AppConfig).appOrigin, 'X-CSRF': '1' };
}
