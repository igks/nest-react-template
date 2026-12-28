import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PasswordResetsService } from './password-resets.service.js';

@Injectable()
export class PasswordResetCleanup {
  constructor(private readonly passwordResets: PasswordResetsService) {}

  @Cron(CronExpression.EVERY_HOUR, {
    name: 'password-reset-cleanup',
    waitForCompletion: true,
  })
  async removeExpired(): Promise<void> {
    await this.passwordResets.removeExpired();
  }
}
