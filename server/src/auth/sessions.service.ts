import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Not, Repository } from 'typeorm';
import { SessionEntity } from './session.entity.js';

const day = 24 * 60 * 60 * 1000;
const maxIdle = 7 * day;
const maxAge = 30 * day;

export interface Session {
  id: string;
  userId: number;
  token: string;
  expiresAt: Date;
}

export type Rotation =
  | { status: 'rotated'; session: Session }
  | { status: 'reused'; userId: number; sessionId: string }
  | { status: 'invalid' };

@Injectable()
export class SessionsService {
  constructor(
    @InjectRepository(SessionEntity)
    private readonly sessions: Repository<SessionEntity>,
  ) {}

  async start(userId: number): Promise<Session> {
    const createdAt = new Date();
    await this.sessions.delete({
      userId,
      expiresAt: LessThanOrEqual(createdAt),
    });
    const id = randomUUID();
    const secret = newSecret();
    const expiresAt = expiryFor(createdAt);
    await this.sessions.insert({
      id,
      userId,
      tokenHash: hashOf(secret),
      createdAt,
      expiresAt,
    });
    return { id, userId, token: `${id}.${secret}`, expiresAt };
  }

  async rotate(token: string): Promise<Rotation> {
    const parts = parse(token);
    const found = parts && (await this.sessions.findOneBy({ id: parts.id }));
    if (!found) {
      return { status: 'invalid' };
    }
    const { id, userId } = found;
    if (found.expiresAt.getTime() <= Date.now()) {
      await this.sessions.delete({ id });
      return { status: 'invalid' };
    }

    const oldHash = hashOf(parts.secret);
    if (timingSafeEqual(found.tokenHash, oldHash)) {
      const next = newSecret();
      const expiresAt = expiryFor(found.createdAt);
      const { affected } = await this.sessions.update(
        { id, tokenHash: oldHash },
        { tokenHash: hashOf(next), expiresAt },
      );
      if (affected) {
        const session = { id, userId, token: `${id}.${next}`, expiresAt };
        return { status: 'rotated', session };
      }
    }

    const { affected: ended } = await this.sessions.delete({ id });
    return ended
      ? { status: 'reused', userId, sessionId: id }
      : { status: 'invalid' };
  }

  async end(token: string): Promise<void> {
    const parts = parse(token);
    if (parts) {
      await this.sessions.delete({ id: parts.id });
    }
  }

  async endAll(userId: number): Promise<void> {
    await this.sessions.delete({ userId });
  }

  async endAllExcept(userId: number, sessionId: string): Promise<void> {
    await this.sessions.delete({ userId, id: Not(sessionId) });
  }
}

function parse(token: string): { id: string; secret: string } | undefined {
  const [, id, secret] = /^([0-9a-f-]{36})\.([\w-]{43})$/.exec(token) ?? [];
  return id && secret ? { id, secret } : undefined;
}

function newSecret(): string {
  return randomBytes(32).toString('base64url');
}

function hashOf(secret: string): Buffer {
  return createHash('sha256').update(secret).digest();
}

function expiryFor(createdAt: Date): Date {
  return new Date(Math.min(Date.now() + maxIdle, createdAt.getTime() + maxAge));
}
