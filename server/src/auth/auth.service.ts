import {
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { AppConfig } from '../config/app-config.js';
import { UnitOfWork } from '../database/unit-of-work.js';
import { type Session, SessionsService } from '../sessions/sessions.service.js';
import { UsersService } from '../users/users.service.js';
import type { Account } from './dto/responses.js';
import { hashPassword, verifyPassword } from './password-hasher.js';

@Injectable()
export class AuthService {
  private readonly securityLog = new Logger('Security');

  constructor(
    private readonly config: AppConfig,
    private readonly users: UsersService,
    private readonly sessions: SessionsService,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async register(email: string, password: string): Promise<Session> {
    if (!this.config.registrationEnabled) {
      throw new ForbiddenException('Registration is closed');
    }
    const passwordHash = await hashPassword(password);
    const { userId, session } = await this.unitOfWork.run(async () => {
      const userId = await this.users.create(email, passwordHash);
      const session = await this.sessions.start(userId);
      return { userId, session };
    });
    this.logLogin(userId);
    return session;
  }

  async login(email: string, password: string): Promise<Session> {
    const user = await this.users.findByEmail(email);
    const correct = await verifyPassword(user?.passwordHash, password);
    if (!user || !correct) {
      this.securityLog.warn({ event: 'login failed', userId: user?.id });
      throw new UnauthorizedException('Wrong email or password');
    }
    const session = await this.sessions.start(user.id);
    this.logLogin(user.id);
    return session;
  }

  async refresh(token: string): Promise<Session> {
    const rotation = await this.sessions.rotate(token);
    if (rotation.status === 'rotated') {
      return rotation.session;
    }
    if (rotation.status === 'reused') {
      this.logReuse(rotation.userId);
    }
    throw new UnauthorizedException('Login required');
  }

  async logout(token: string): Promise<void> {
    const ending = await this.sessions.end(token);
    if (ending.status === 'reused') {
      this.logReuse(ending.userId);
    }
  }

  async logoutAll(userId: number): Promise<void> {
    await this.sessions.endAll(userId);
  }

  async account(userId: number): Promise<Account> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new UnauthorizedException('Login required');
    }
    const { id, email, createdAt } = user;
    return { id, email, createdAt };
  }

  private logLogin(userId: number): void {
    this.securityLog.log({ event: 'login', userId });
  }

  private logReuse(userId: number): void {
    this.securityLog.warn({ event: 'refresh token reused', userId });
  }
}
