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

  findByEmail(email: string): Promise<UserEntity | null> {
    return this.users.findOneBy({ email: normalizeEmail(email) });
  }

  findById(id: number): Promise<UserEntity | null> {
    return this.users.findOneBy({ id });
  }

  async create(email: string, passwordHash: string): Promise<UserEntity> {
    try {
      const { id } = await this.users.save({
        email: normalizeEmail(email),
        passwordHash,
      });
      return await this.users.findOneByOrFail({ id });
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
