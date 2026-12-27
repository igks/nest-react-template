import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { normalizeEmail } from './email.js';
import { UserEntity } from './user.entity.js';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly users: Repository<UserEntity>,
  ) {}

  async create(email: string, passwordHash: string): Promise<void> {
    try {
      await this.users.insert({ email: normalizeEmail(email), passwordHash });
    } catch (error) {
      if (isDuplicate(error)) {
        throw new ConflictException('This email already has an account');
      }
      throw error;
    }
  }
}

function isDuplicate(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    'code' in error.driverError &&
    error.driverError.code === 'ER_DUP_ENTRY'
  );
}
