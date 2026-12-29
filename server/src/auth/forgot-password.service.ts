import { ForbiddenException, Injectable } from '@nestjs/common';
import { AppConfig } from '../config/app-config.js';
import { MailSender } from '../mail/mail-sender.js';
import {
  lifetimeMinutes,
  PasswordResetsService,
} from '../password-resets/password-resets.service.js';
import type { UserEntity } from '../users/user.entity.js';
import { UsersService } from '../users/users.service.js';
import { maxResetMailsPerDay } from './link-limits.js';
import { type LinkRequest, LinkRequests } from './link-requests.js';

@Injectable()
export class ForgotPasswordService extends LinkRequests {
  constructor(
    private readonly config: AppConfig,
    private readonly users: UsersService,
    private readonly passwordResets: PasswordResetsService,
    mailSender: MailSender,
  ) {
    super('password reset', maxResetMailsPerDay(config), mailSender);
  }

  request(email: string, ip: string): void {
    if (!this.config.mail) {
      throw new ForbiddenException('Password reset by email is turned off');
    }
    this.handleLater(ip, () => this.find(email));
  }

  private async find(email: string): Promise<LinkRequest> {
    const user = await this.users.findByEmail(email);
    if (!user) {
      return {};
    }
    const write = async () =>
      this.linkMail(user, await this.passwordResets.create(user.id));
    return { userId: user.id, mail: { limitedBy: String(user.id), write } };
  }

  private linkMail({ email }: UserEntity, token: string) {
    const { appOrigin } = this.config;
    return {
      kind: 'reset link',
      to: email,
      subject: 'Choose a new password',
      text: `Somebody asked for a new password for your account at ${appOrigin}.

Open this link to choose one. It works for ${lifetimeMinutes} minutes:

${appOrigin}/reset-password#token=${token}

If it was not you, ignore this mail. Your password stays as it is.
`,
    };
  }
}
