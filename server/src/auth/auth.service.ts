import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { AppConfig } from '../config/app-config.js';
import { UnitOfWork } from '../database/unit-of-work.js';
import { PasswordResetsService } from '../password-resets/password-resets.service.js';
import { RegistrationLinksService } from '../registration-links/registration-links.service.js';
import { type Session, SessionsService } from '../sessions/sessions.service.js';
import type { UserEntity } from '../users/user.entity.js';
import { UsersService } from '../users/users.service.js';
import type { Account, Registration } from './dto/responses.js';
import { type LoginAttempt, LoginLimits } from './login-limits.js';
import { hashPassword, verifyPassword } from './password-hasher.js';

export type Login = Session & { mustChangePassword: boolean };

@Injectable()
export class AuthService {
  private readonly securityLog = new Logger('Security');

  constructor(
    private readonly config: AppConfig,
    private readonly users: UsersService,
    private readonly passwordResets: PasswordResetsService,
    private readonly registrationLinks: RegistrationLinksService,
    private readonly sessions: SessionsService,
    private readonly unitOfWork: UnitOfWork,
    private readonly loginLimits: LoginLimits,
  ) {}

  registration(): Registration {
    if (!this.config.registrationEnabled) {
      return { method: 'closed' };
    }
    return {
      method: this.config.emailVerificationEnabled ? 'link' : 'password',
    };
  }

  async register(
    email: string,
    password: string,
    linkToken?: string,
    previousToken?: string,
  ): Promise<Login> {
    if (!this.config.registrationEnabled) {
      throw new ForbiddenException('Registration is closed');
    }
    const link = this.config.emailVerificationEnabled
      ? (linkToken ?? '')
      : undefined;
    if (
      link !== undefined &&
      !(await this.registrationLinks.works(link, email))
    ) {
      throw this.linkRefusal();
    }
    const passwordHash = await hashPassword(password);
    const { userId, session } = await this.unitOfWork.run(async () => {
      if (
        link !== undefined &&
        !(await this.registrationLinks.use(link, email))
      ) {
        throw this.linkRefusal();
      }
      const userId = await this.users.create(email, passwordHash);
      const session = await this.sessions.start(userId);
      return { userId, session };
    });
    this.securityLog.log({ event: 'registered', userId });
    await this.endSession(previousToken);
    return { ...session, mustChangePassword: false };
  }

  async login(
    email: string,
    password: string,
    ip: string,
    previousToken?: string,
  ): Promise<Login> {
    const attempt = this.startLogin(email, ip);
    const user = await this.users.findByEmail(email);
    const correct = await verifyPassword(user?.passwordHash, password);
    if (!user || !correct) {
      this.securityLog.warn({ event: 'login failed', userId: user?.id });
      throw new UnauthorizedException('Wrong email or password');
    }
    const { temporaryPasswordExpiresAt } = user;
    if (
      temporaryPasswordExpiresAt &&
      temporaryPasswordExpiresAt <= new Date()
    ) {
      this.securityLog.warn({
        event: 'temporary password expired',
        userId: user.id,
      });
      throw new UnauthorizedException(
        'This temporary password has expired. Ask for a new one.',
      );
    }
    attempt.succeeded();
    const session = await this.sessions.start(user.id);
    this.securityLog.log({ event: 'login', userId: user.id });
    await this.endSession(previousToken);
    return {
      ...session,
      mustChangePassword: temporaryPasswordExpiresAt !== null,
    };
  }

  async refresh(token: string): Promise<Login> {
    const rotation = await this.sessions.rotate(token);
    if (rotation.status === 'rotated') {
      const { session } = rotation;
      const user = await this.userOrFail(session.userId);
      return {
        ...session,
        mustChangePassword: user.temporaryPasswordExpiresAt !== null,
      };
    }
    if (rotation.status === 'reused') {
      this.logReuse(rotation.userId);
    }
    throw new UnauthorizedException('Login required');
  }

  async logout(userId: number, token: string): Promise<void> {
    await this.endSession(token);
    this.securityLog.log({ event: 'logout', userId });
  }

  async logoutAll(userId: number): Promise<void> {
    await this.sessions.endAll(userId);
    this.securityLog.log({ event: 'logout everywhere', userId });
  }

  async changePassword(
    userId: number,
    token: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const { passwordHash } = await this.userOrFail(userId);
    if (!(await verifyPassword(passwordHash, currentPassword))) {
      this.securityLog.warn({ event: 'password change failed', userId });
      throw new ForbiddenException('The current password is wrong');
    }
    if (newPassword === currentPassword) {
      throw new BadRequestException({
        message: ['newPassword must differ from the current password'],
      });
    }
    const newHash = await hashPassword(newPassword);
    await this.unitOfWork.run(async () => {
      await this.users.changePassword(userId, newHash);
      await this.passwordResets.endAll(userId);
      await this.sessions.endOthers(userId, token);
    });
    this.securityLog.log({ event: 'password changed', userId });
  }

  async account(userId: number): Promise<Account> {
    const { id, email, createdAt } = await this.userOrFail(userId);
    return { id, email, createdAt };
  }

  private linkRefusal(): BadRequestException {
    this.securityLog.warn({ event: 'registration failed' });
    return new BadRequestException(
      'This link no longer works. Ask for a new one.',
    );
  }

  private startLogin(email: string, ip: string): LoginAttempt {
    try {
      return this.loginLimits.start(email, ip);
    } catch (error) {
      this.securityLog.warn({ event: 'login limited' });
      throw error;
    }
  }

  private async userOrFail(userId: number): Promise<UserEntity> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new UnauthorizedException('Login required');
    }
    return user;
  }

  private async endSession(token = ''): Promise<void> {
    const ending = await this.sessions.end(token);
    if (ending.status === 'reused') {
      this.logReuse(ending.userId);
    }
  }

  private logReuse(userId: number): void {
    this.securityLog.warn({ event: 'refresh token reused', userId });
  }
}
