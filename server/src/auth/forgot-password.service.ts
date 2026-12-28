import {
  ForbiddenException,
  Injectable,
  Logger,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { AppConfig } from '../config/app-config.js';
import { MailSender } from '../mail/mail-sender.js';
import {
  lifetimeMinutes,
  PasswordResetsService,
} from '../password-resets/password-resets.service.js';
import type { UserEntity } from '../users/user.entity.js';
import { UsersService } from '../users/users.service.js';
import { ResetLinkLimits } from './reset-link-limits.js';

@Injectable()
export class ForgotPasswordService implements OnApplicationShutdown {
  private readonly securityLog = new Logger('Security');
  private readonly logger = new Logger(ForgotPasswordService.name);
  private readonly running = new Set<Promise<void>>();

  constructor(
    private readonly config: AppConfig,
    private readonly users: UsersService,
    private readonly passwordResets: PasswordResetsService,
    private readonly mailSender: MailSender,
    private readonly limits: ResetLinkLimits,
  ) {}

  request(email: string, ip: string): void {
    if (!this.config.mail) {
      throw new ForbiddenException('Password reset by email is turned off');
    }
    this.countRequest(ip);
    const running = this.sendLink(email)
      .catch((error: unknown) => this.logger.error(error))
      .finally(() => this.running.delete(running));
    this.running.add(running);
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.all(this.running);
  }

  private countRequest(ip: string): void {
    try {
      this.limits.countRequest(ip);
    } catch (error) {
      this.securityLog.warn({
        event: 'password reset limited',
        reason: 'limit of the client',
      });
      throw error;
    }
  }

  private async sendLink(email: string): Promise<void> {
    const user = await this.users.findByEmail(email);
    this.securityLog.log({
      event: 'password reset requested',
      userId: user?.id,
    });
    if (!user) {
      return;
    }
    const start = this.limits.startMail(user.id);
    if (!start.allowed) {
      this.logLimit(user.id, start.reason);
      return;
    }
    let sent = false;
    try {
      const token = await this.passwordResets.create(user.id);
      sent = await this.mailSender.send(this.linkMail(user, token));
    } finally {
      start.finished(sent);
      this.logEnd(user.id, sent);
    }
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

  private logLimit(userId: number, reason: string): void {
    const entry = { event: 'password reset limited', userId, reason };
    if (reason === 'daily limit of all accounts') {
      this.securityLog.error(entry);
    } else {
      this.securityLog.warn(entry);
    }
  }

  private logEnd(userId: number, sent: boolean): void {
    if (sent) {
      this.securityLog.log({ event: 'password reset mail sent', userId });
    } else {
      this.securityLog.warn({ event: 'password reset mail failed', userId });
    }
  }
}
