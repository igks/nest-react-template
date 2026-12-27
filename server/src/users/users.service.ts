import { ConflictException, Injectable } from '@nestjs/common';
import { QueryFailedError, type Repository } from 'typeorm';
import { UnitOfWork } from '../database/unit-of-work.js';
import { normalizeEmail } from './email.js';
import { UserEntity } from './user.entity.js';

@Injectable()
export class UsersService {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  private get users(): Repository<UserEntity> {
    return this.unitOfWork.repository(UserEntity);
  }

  findByEmail(email: string): Promise<UserEntity | null> {
    return this.users.findOneBy({ email: normalizeEmail(email) });
  }

  async create(email: string, passwordHash: string): Promise<number> {
    try {
      const { identifiers } = await this.users.insert({
        email: normalizeEmail(email),
        passwordHash,
      });
      return identifiers[0]!.id;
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
