import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { sessionExpiry } from './session-expiry.js';
import { SessionEntity } from './session.entity.js';

export interface Session {
  token: string;
  expiresAt: Date;
}

@Injectable()
export class SessionsService {
  constructor(
    @InjectRepository(SessionEntity)
    private readonly sessions: Repository<SessionEntity>,
  ) {}

  async start(userId: number): Promise<Session> {
    const token = randomBytes(32).toString('base64url');
    const createdAt = new Date();
    const expiresAt = sessionExpiry(createdAt, createdAt);
    await this.sessions.insert({
      userId,
      tokenHash: hashToken(token),
      createdAt,
      updatedAt: createdAt,
      expiresAt,
    });
    return { token, expiresAt };
  }
}

function hashToken(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}
