import { Injectable } from '@nestjs/common';
import { UsersService } from '../users/users.service.js';
import { hashPassword } from './password-hasher.js';

@Injectable()
export class AuthService {
  constructor(private readonly users: UsersService) {}

  async register(email: string, password: string): Promise<void> {
    await this.users.create(email, await hashPassword(password));
  }
}
