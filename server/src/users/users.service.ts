import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { UnitOfWork } from '../database/unit-of-work.js';
import { normalizeEmail } from './email.js';
import { UserEntity } from './user.entity.js';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly ownRepository: Repository<UserEntity>,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  private get users(): Repository<UserEntity> {
    return this.unitOfWork.repositoryFor(this.ownRepository);
  }

  findByEmail(email: string): Promise<UserEntity | null> {
    return this.users.findOneBy({ email: normalizeEmail(email) });
  }

  findById(id: number): Promise<UserEntity | null> {
    return this.users.findOneBy({ id });
  }

  async lock(id: number): Promise<void> {
    await this.users.findOneOrFail({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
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

  async changePassword(id: number, passwordHash: string): Promise<void> {
    await this.users.update(
      { id },
      { passwordHash, temporaryPasswordExpiresAt: null, updatedBy: id },
    );
  }

  async setTemporaryPassword(
    id: number,
    passwordHash: string,
    expiresAt: Date,
  ): Promise<void> {
    await this.users.update(
      { id },
      { passwordHash, temporaryPasswordExpiresAt: expiresAt, updatedBy: null },
    );
  }
}

function isDuplicate(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    'code' in error.driverError &&
    error.driverError.code === 'ER_DUP_ENTRY'
  );
}
