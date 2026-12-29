import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { RegistrationLinksService } from './registration-links.service.js';

@Injectable()
export class RegistrationLinkCleanup {
  constructor(private readonly registrationLinks: RegistrationLinksService) {}

  @Cron(CronExpression.EVERY_HOUR, {
    name: 'registration-link-cleanup',
    waitForCompletion: true,
  })
  async removeExpired(): Promise<void> {
    await this.registrationLinks.removeExpired();
  }
}
