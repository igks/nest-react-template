import {
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { AppConfig } from '../config/app-config.js';
import { type Session, SessionsService } from '../sessions/sessions.service.js';
import { UsersService } from '../users/users.service.js';
import { hashPassword, verifyPassword } from './password-hasher.js';

@Injectable()
export class AuthService {
  private readonly securityLog = new Logger('Security');

  constructor(
    private readonly config: AppConfig,
    private readonly users: UsersService,
    private readonly sessions: SessionsService,
  ) {}

  async register(email: string, password: string): Promise<Session> {
    if (!this.config.registrationEnabled) {
      throw new ForbiddenException('Registration is closed');
    }
    const userId = await this.users.create(email, await hashPassword(password));
    return this.startSession(userId);
  }

  async login(email: string, password: string): Promise<Session> {
    const user = await this.users.findByEmail(email);
    const correct = await verifyPassword(user?.passwordHash, password);
    if (!user || !correct) {
      this.securityLog.warn({ event: 'login failed', userId: user?.id });
      throw new UnauthorizedException('Wrong email or password');
    }
    return this.startSession(user.id);
  }

  private async startSession(userId: number): Promise<Session> {
    const session = await this.sessions.start(userId);
    this.securityLog.log({ event: 'login', userId });
    return session;
  }
}
