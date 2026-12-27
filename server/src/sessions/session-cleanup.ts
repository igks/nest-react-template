import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SessionsService } from './sessions.service.js';

@Injectable()
export class SessionCleanup {
  constructor(private readonly sessions: SessionsService) {}

  @Cron(CronExpression.EVERY_HOUR, {
    name: 'session-cleanup',
    waitForCompletion: true,
  })
  async removeExpired(): Promise<void> {
    await this.sessions.removeExpired();
  }
}
