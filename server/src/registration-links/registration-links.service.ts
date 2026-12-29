import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Repository } from 'typeorm';
import { UnitOfWork } from '../database/unit-of-work.js';
import { hashToken, newToken } from '../secret-token.js';
import { normalizeEmail } from '../users/email.js';
import { RegistrationLinkEntity } from './registration-link.entity.js';

export const lifetimeMinutes = 10;

@Injectable()
export class RegistrationLinksService {
  constructor(
    @InjectRepository(RegistrationLinkEntity)
    private readonly ownRepository: Repository<RegistrationLinkEntity>,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  private get links(): Repository<RegistrationLinkEntity> {
    return this.unitOfWork.repositoryFor(this.ownRepository);
  }

  async create(email: string): Promise<string> {
    const token = newToken();
    await this.links.insert({
      email: normalizeEmail(email),
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + lifetimeMinutes * 60 * 1000),
    });
    return token;
  }

  async removeExpired(): Promise<void> {
    await this.links.delete({ expiresAt: LessThanOrEqual(new Date()) });
  }
}
