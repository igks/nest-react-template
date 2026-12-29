import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { AppConfig } from '../config/app-config.js';
import { UnitOfWork } from '../database/unit-of-work.js';
import { MailSender } from '../mail/mail-sender.js';
import { PasswordResetsService } from '../password-resets/password-resets.service.js';
import { SessionsService } from '../sessions/sessions.service.js';
import { UsersService } from '../users/users.service.js';
import { hashPassword } from './password-hasher.js';

@Injectable()
export class ResetPasswordService {
  private readonly securityLog = new Logger('Security');

  constructor(
    private readonly config: AppConfig,
    private readonly users: UsersService,
    private readonly passwordResets: PasswordResetsService,
    private readonly sessions: SessionsService,
    private readonly unitOfWork: UnitOfWork,
    private readonly mailSender: MailSender,
  ) {}

  async reset(token: string, newPassword: string): Promise<void> {
    if (!this.config.mail) {
      throw new ForbiddenException('Password reset by email is turned off');
    }
    const userId = await this.passwordResets.findUserId(token);
    const user = userId && (await this.users.findById(userId));
    if (!user) {
      throw this.refusal();
    }
    const passwordHash = await hashPassword(newPassword);
    await this.unitOfWork.run(async () => {
      await this.users.changePassword(user.id, passwordHash);
      if (!(await this.passwordResets.use(token))) {
        throw this.refusal();
      }
      await this.passwordResets.endAll(user.id);
      await this.sessions.endAll(user.id);
    });
    this.securityLog.log({ event: 'password reset', userId: user.id });
    void this.mailSender.send(this.changedMail(user.email));
  }

  private refusal(): BadRequestException {
    this.securityLog.warn({ event: 'password reset failed' });
    return new BadRequestException(
      'This link no longer works. Ask for a new one.',
    );
  }

  private changedMail(to: string) {
    const { appOrigin } = this.config;
    return {
      kind: 'password changed',
      to,
      subject: 'Your password was changed',
      text: `The password of your account at ${appOrigin} was changed with a link from this mailbox. All devices have to log in again.

If it was not you, somebody else can read your mail. Change the password of your mailbox first, then choose "Forgot your password?" on the login page.
`,
    };
  }
}
