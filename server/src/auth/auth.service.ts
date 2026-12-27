import {
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppConfig } from '../config/app-config.js';
import { UsersService } from '../users/users.service.js';
import type { Login } from './access-tokens.js';
import type { Account } from './dto/responses.js';
import { LoginThrottle } from './login-throttle.js';
import { hashPassword, verifyPassword } from './password-hasher.js';
import { replacePassword } from './replace-password.js';
import { type Session, SessionsService } from './sessions.service.js';

@Injectable()
export class AuthService {
  private readonly securityLog = new Logger('Security');

  constructor(
    private readonly config: AppConfig,
    private readonly dataSource: DataSource,
    private readonly users: UsersService,
    private readonly sessions: SessionsService,
    private readonly throttle: LoginThrottle,
  ) {}

  async register(
    email: string,
    password: string,
    ip: string,
  ): Promise<Session> {
    if (!this.config.registrationEnabled) {
      throw new ForbiddenException('Registration is closed');
    }
    this.throttle.registration(ip);
    const user = await this.users.create(email, await hashPassword(password));
    this.securityLog.log({ event: 'registered', userId: user.id, ip });
    return this.sessions.start(user.id);
  }

  async login(email: string, password: string, ip: string): Promise<Session> {
    const attempt = this.throttle.login(email, ip);
    const user = await this.users.findByEmail(email);
    const correct = await verifyPassword(user?.passwordHash, password);
    if (!user || !correct) {
      this.securityLog.warn({ event: 'login failed', userId: user?.id, ip });
      throw new UnauthorizedException('Wrong email or password');
    }
    attempt.succeeded();
    this.securityLog.log({ event: 'login', userId: user.id, ip });
    return this.sessions.start(user.id);
  }

  async refresh(token: string, ip: string): Promise<Session | undefined> {
    const result = await this.sessions.rotate(token);
    if (result.status === 'rotated') {
      return result.session;
    }
    if (result.status === 'reused') {
      const { userId, sessionId } = result;
      const event = 'refresh token reused';
      this.securityLog.warn({ event, userId, sessionId, ip });
    }
    return undefined;
  }

  logout(token: string): Promise<void> {
    return this.sessions.end(token);
  }

  async logoutAll(userId: number, ip: string): Promise<void> {
    await this.sessions.endAll(userId);
    this.securityLog.log({ event: 'logged out everywhere', userId, ip });
  }

  async account(userId: number): Promise<Account> {
    const { id, email, createdAt } = await this.userOrFail(userId);
    return { id, email, createdAt };
  }

  async changePassword(
    { userId, sessionId }: Login,
    currentPassword: string,
    newPassword: string,
    ip: string,
  ): Promise<void> {
    const attempt = this.throttle.passwordChange(userId);
    const { passwordHash } = await this.userOrFail(userId);
    if (!(await verifyPassword(passwordHash, currentPassword))) {
      this.securityLog.warn({ event: 'password change failed', userId, ip });
      throw new ForbiddenException('The current password is wrong');
    }
    attempt.succeeded();
    await replacePassword(this.dataSource, userId, newPassword, sessionId);
    this.securityLog.log({ event: 'password changed', userId, ip });
  }

  private async userOrFail(userId: number) {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new UnauthorizedException('Login required');
    }
    return user;
  }
}
