import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Not, Repository } from 'typeorm';
import { UnitOfWork } from '../database/unit-of-work.js';
import { ReplacedTokenEntity } from './replaced-token.entity.js';
import { sessionExpiry } from './session-expiry.js';
import { SessionEntity } from './session.entity.js';

export interface Session {
  userId: number;
  token: string;
  expiresAt: Date;
}

type Refusal = { status: 'reused'; userId: number } | { status: 'invalid' };

export type Rotation = { status: 'rotated'; session: Session } | Refusal;

export type Ending = { status: 'ended' } | Refusal;

@Injectable()
export class SessionsService {
  constructor(
    @InjectRepository(SessionEntity)
    private readonly ownRepository: Repository<SessionEntity>,
    @InjectRepository(ReplacedTokenEntity)
    private readonly ownReplacedTokens: Repository<ReplacedTokenEntity>,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  private get sessions(): Repository<SessionEntity> {
    return this.unitOfWork.repositoryFor(this.ownRepository);
  }

  private get replacedTokens(): Repository<ReplacedTokenEntity> {
    return this.unitOfWork.repositoryFor(this.ownReplacedTokens);
  }

  async start(userId: number): Promise<Session> {
    const token = newToken();
    const createdAt = new Date();
    const expiresAt = sessionExpiry(createdAt, createdAt);
    await this.sessions.insert({
      userId,
      tokenHash: hashToken(token),
      createdAt,
      updatedAt: createdAt,
      expiresAt,
    });
    return { userId, token, expiresAt };
  }

  async rotate(token: string): Promise<Rotation> {
    const tokenHash = hashToken(token);
    const current = await this.sessions.findOneBy({ tokenHash });
    if (!current) {
      return this.endIfReplaced(tokenHash);
    }
    const now = new Date();
    if (current.expiresAt <= now) {
      return { status: 'invalid' };
    }
    const session = {
      userId: current.userId,
      token: newToken(),
      expiresAt: sessionExpiry(current.createdAt, now),
    };
    const replaced = await this.replaceToken(current, session);
    return replaced ? { status: 'rotated', session } : this.endReused(current);
  }

  async end(token: string): Promise<Ending> {
    const tokenHash = hashToken(token);
    const { affected } = await this.sessions.delete({ tokenHash });
    return affected ? { status: 'ended' } : this.endIfReplaced(tokenHash);
  }

  async endAll(userId: number): Promise<void> {
    await this.sessions.delete({ userId });
  }

  async endEverybodys(): Promise<void> {
    await this.sessions.deleteAll();
  }

  async endOthers(userId: number, token: string): Promise<void> {
    const tokenHash = hashToken(token);
    const current = await this.sessions.findOneBy({ userId, tokenHash });
    if (!current) {
      return this.endAll(userId);
    }
    await this.sessions.delete({ userId, id: Not(current.id) });
  }

  async removeExpired(): Promise<void> {
    await this.sessions.delete({ expiresAt: LessThanOrEqual(new Date()) });
  }

  private replaceToken(
    { id, tokenHash }: SessionEntity,
    { token, expiresAt }: Session,
  ): Promise<boolean> {
    return this.unitOfWork.run(async () => {
      const { affected } = await this.sessions.update(
        { id, tokenHash },
        { tokenHash: hashToken(token), expiresAt },
      );
      if (!affected) {
        return false;
      }
      await this.replacedTokens.insert({ sessionId: id, tokenHash });
      return true;
    });
  }

  private async endIfReplaced(tokenHash: Buffer): Promise<Refusal> {
    const replaced = await this.replacedTokens.findOneBy({ tokenHash });
    const session =
      replaced && (await this.sessions.findOneBy({ id: replaced.sessionId }));
    return session ? this.endReused(session) : { status: 'invalid' };
  }

  private async endReused({ id, userId }: SessionEntity): Promise<Refusal> {
    const { affected } = await this.sessions.delete({ id });
    return affected ? { status: 'reused', userId } : { status: 'invalid' };
  }
}

function newToken(): string {
  return randomBytes(32).toString('base64url');
}

function hashToken(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}
