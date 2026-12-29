import { Column, Entity, Index } from 'typeorm';
import { AuditableEntity } from '../database/auditable-entity.js';

@Entity('registration_links')
export class RegistrationLinkEntity extends AuditableEntity {
  @Column({ type: 'varchar', length: 254, collation: 'utf8mb4_bin' })
  @Index('idx_registration_links_email')
  email!: string;

  @Column({ name: 'token_hash', type: 'binary', length: 32 })
  @Index('uq_registration_links_token_hash', { unique: true })
  tokenHash!: Buffer;

  @Column({ name: 'expires_at', type: 'datetime', precision: 3 })
  @Index('idx_registration_links_expires_at')
  expiresAt!: Date;
}
