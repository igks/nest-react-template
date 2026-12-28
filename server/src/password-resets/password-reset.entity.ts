import { Column, Entity, ForeignKey, Index } from 'typeorm';
import { AuditableEntity } from '../database/auditable-entity.js';
import { UserEntity } from '../users/user.entity.js';

@Entity('password_resets')
export class PasswordResetEntity extends AuditableEntity {
  @Column({ name: 'user_id', type: 'int', unsigned: true })
  @Index('idx_password_resets_user_id')
  @ForeignKey(() => UserEntity, {
    name: 'fk_password_resets_user_id',
    onDelete: 'CASCADE',
  })
  userId!: number;

  @Column({ name: 'token_hash', type: 'binary', length: 32 })
  @Index('uq_password_resets_token_hash', { unique: true })
  tokenHash!: Buffer;

  @Column({ name: 'expires_at', type: 'datetime', precision: 3 })
  @Index('idx_password_resets_expires_at')
  expiresAt!: Date;
}
