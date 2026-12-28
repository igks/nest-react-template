import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, MoreThan, Repository } from 'typeorm';
import { UnitOfWork } from '../database/unit-of-work.js';
import { hashToken, newToken } from '../secret-token.js';
import { PasswordResetEntity } from './password-reset.entity.js';

export const lifetimeMinutes = 10;

@Injectable()
export class PasswordResetsService {
  constructor(
    @InjectRepository(PasswordResetEntity)
    private readonly ownRepository: Repository<PasswordResetEntity>,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  private get resets(): Repository<PasswordResetEntity> {
    return this.unitOfWork.repositoryFor(this.ownRepository);
  }

  async create(userId: number): Promise<string> {
    const token = newToken();
    await this.resets.insert({
      userId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + lifetimeMinutes * 60 * 1000),
    });
    return token;
  }

  async findUserId(token: string): Promise<number | undefined> {
    const reset = await this.resets.findOneBy(unexpired(token));
    return reset?.userId;
  }

  async use(token: string): Promise<boolean> {
    const { affected } = await this.resets.delete(unexpired(token));
    return affected === 1;
  }

  async endAll(userId: number): Promise<void> {
    await this.resets.delete({ userId });
  }

  async endEverybodys(): Promise<void> {
    await this.resets.deleteAll();
  }

  async removeExpired(): Promise<void> {
    await this.resets.delete({ expiresAt: LessThanOrEqual(new Date()) });
  }
}

function unexpired(token: string) {
  return { tokenHash: hashToken(token), expiresAt: MoreThan(new Date()) };
}
