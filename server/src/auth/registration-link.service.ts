import { ForbiddenException, Injectable } from '@nestjs/common';
import { AppConfig } from '../config/app-config.js';
import { MailSender } from '../mail/mail-sender.js';
import type { Mail } from '../mail/resend-api.js';
import {
  lifetimeMinutes,
  RegistrationLinksService,
} from '../registration-links/registration-links.service.js';
import { UsersService } from '../users/users.service.js';
import { maxRegistrationMailsPerDay } from './link-limits.js';
import { type LinkRequest, LinkRequests } from './link-requests.js';

@Injectable()
export class RegistrationLinkService extends LinkRequests {
  constructor(
    private readonly config: AppConfig,
    private readonly users: UsersService,
    private readonly registrationLinks: RegistrationLinksService,
    mailSender: MailSender,
  ) {
    super('registration link', maxRegistrationMailsPerDay, mailSender);
  }

  request(email: string, ip: string): void {
    if (!this.config.registrationEnabled) {
      throw new ForbiddenException('Registration is closed');
    }
    if (!this.config.emailVerificationEnabled) {
      throw new ForbiddenException('Email verification is turned off');
    }
    this.handleLater(ip, () => this.find(email));
  }

  private async find(email: string): Promise<LinkRequest> {
    const user = await this.users.findByEmail(email);
    const write = async () =>
      user
        ? this.accountMail(user.email)
        : this.linkMail(email, await this.registrationLinks.create(email));
    return { userId: user?.id, mail: { limitedBy: email, write } };
  }

  private linkMail(email: string, token: string): Mail {
    const { appOrigin } = this.config;
    const secret = new URLSearchParams({ token, email });
    return {
      kind: 'registration link',
      to: email,
      subject: 'Create your account',
      text: `Somebody asked for an account at ${appOrigin} with this email address.

Open this link to choose a password. It works for ${lifetimeMinutes} minutes:

${appOrigin}/complete-registration#${secret}

If it was not you, ignore this mail. No account is created then.
`,
    };
  }

  private accountMail(to: string): Mail {
    const { appOrigin } = this.config;
    return {
      kind: 'account exists',
      to,
      subject: 'You already have an account',
      text: `Somebody asked for an account at ${appOrigin} with this email address, but you have one already.

Log in here: ${appOrigin}/login
Did you forget your password? Choose a new one: ${appOrigin}/forgot-password

If it was not you, ignore this mail. Nothing has changed.
`,
    };
  }
}
