import { Column, Entity, ForeignKey, Index } from 'typeorm';
import { AuditableEntity } from '../database/auditable-entity.js';
import { SessionEntity } from './session.entity.js';

@Entity('replaced_tokens')
export class ReplacedTokenEntity extends AuditableEntity {
  @Column({ name: 'session_id', type: 'int', unsigned: true })
  @Index('idx_replaced_tokens_session_id')
  @ForeignKey(() => SessionEntity, {
    name: 'fk_replaced_tokens_session_id',
    onDelete: 'CASCADE',
  })
  sessionId!: number;

  @Column({ name: 'token_hash', type: 'binary', length: 32 })
  @Index('uq_replaced_tokens_token_hash', { unique: true })
  tokenHash!: Buffer;
}
