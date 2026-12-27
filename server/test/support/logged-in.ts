import { randomBytes } from 'node:crypto';
import type { Provider } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AccessTokenGuard } from '../../src/auth/access-token.guard.js';
import { AccessTokens } from '../../src/auth/access-tokens.js';
import { AppConfig } from '../../src/config/app-config.js';

export const loginProviders: Provider[] = [
  AccessTokens,
  { provide: APP_GUARD, useClass: AccessTokenGuard },
  {
    provide: AppConfig,
    useValue: {
      appOrigin: 'http://127.0.0.1:5000',
      accessTokenKeys: [randomBytes(32)],
    },
  },
];

export async function loggedIn(app: NestExpressApplication, userId = 1) {
  const token = await app
    .get(AccessTokens)
    .issue({ userId, sessionId: 'test' });
  const agent = request.agent(app.getHttpServer());
  agent.set('Authorization', `Bearer ${token}`);
  return agent;
}
