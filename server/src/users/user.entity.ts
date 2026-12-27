import { Column, Entity, Index } from 'typeorm';
import { AuditableEntity } from '../database/auditable-entity.js';

@Entity('users')
export class UserEntity extends AuditableEntity {
  @Column({ type: 'varchar', length: 254, collation: 'utf8mb4_bin' })
  @Index('uq_users_email', { unique: true })
  email!: string;

  @Column({ name: 'password_hash', type: 'varchar', length: 255 })
  passwordHash!: string;
}
