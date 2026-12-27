import { ForbiddenException, Injectable } from '@nestjs/common';
import { AppConfig } from '../config/app-config.js';
import { UsersService } from '../users/users.service.js';
import { hashPassword } from './password-hasher.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly config: AppConfig,
    private readonly users: UsersService,
  ) {}

  async register(email: string, password: string): Promise<void> {
    if (!this.config.registrationEnabled) {
      throw new ForbiddenException('Registration is closed');
    }
    await this.users.create(email, await hashPassword(password));
  }
}
