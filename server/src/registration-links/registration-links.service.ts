import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, MoreThan, Repository } from 'typeorm';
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

  works(token: string, email: string): Promise<boolean> {
    return this.links.existsBy(unexpired(token, email));
  }

  async use(token: string, email: string): Promise<boolean> {
    const ofEmail = { email: normalizeEmail(email) };
    await this.links.find({
      where: ofEmail,
      lock: { mode: 'pessimistic_write' },
    });
    const { affected } = await this.links.delete(unexpired(token, email));
    if (affected !== 1) {
      return false;
    }
    await this.links.delete(ofEmail);
    return true;
  }

  async removeExpired(): Promise<void> {
    await this.links.delete({ expiresAt: LessThanOrEqual(new Date()) });
  }
}

function unexpired(token: string, email: string) {
  return {
    tokenHash: hashToken(token),
    email: normalizeEmail(email),
    expiresAt: MoreThan(new Date()),
  };
}
