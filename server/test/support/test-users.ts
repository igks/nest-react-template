import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource, Like } from 'typeorm';
import { AppConfig } from '../../src/config/app-config.js';
import { UserEntity } from '../../src/users/user.entity.js';

export type Browser = ReturnType<typeof request.agent>;

export interface TestUser {
  email: string;
  password: string;
  browser: Browser;
  accessToken: string;
}

export function randomIp(): string {
  return `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;
}

export class TestUsers {
  private readonly run = randomUUID();
  private count = 0;

  constructor(private readonly app: () => NestExpressApplication) {}

  newEmail(): string {
    return `${this.run}-${++this.count}@example.test`;
  }

  browser(ip = randomIp()): Browser {
    const browser = request.agent(this.app().getHttpServer());
    browser.set('X-Forwarded-For', ip);
    browser.set('Origin', this.app().get(AppConfig).appOrigin);
    browser.set('X-CSRF', '1');
    return browser;
  }

  async register(browser = this.browser()): Promise<TestUser> {
    const email = this.newEmail();
    const password = randomUUID();
    const response = await browser
      .post('/api/auth/register')
      .send({ email, password })
      .expect(201);
    const { accessToken } = response.body;
    return { email, password, browser, accessToken };
  }

  async remove(): Promise<void> {
    await this.app()
      ?.get(DataSource)
      .getRepository(UserEntity)
      .delete({ email: Like(`${this.run}-%`) });
  }
}
