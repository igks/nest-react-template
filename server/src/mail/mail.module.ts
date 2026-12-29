import { Module } from '@nestjs/common';
import { MailSender } from './mail-sender.js';
import { ResendApi } from './resend-api.js';

@Module({
  providers: [MailSender, ResendApi],
  exports: [MailSender],
})
export class MailModule {}
