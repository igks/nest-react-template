import { Column, Entity, ForeignKey, Index } from 'typeorm';
import { AuditableEntity } from '../database/auditable-entity.js';
import { UserEntity } from '../users/user.entity.js';

@Entity('files')
@Index('idx_files_user_id_created_at_id', ['userId', 'createdAt', 'id'])
export class FileEntity extends AuditableEntity {
  @Column({ name: 'user_id', type: 'int', unsigned: true })
  @ForeignKey(() => UserEntity, {
    name: 'fk_files_user_id',
    onDelete: 'CASCADE',
  })
  userId!: number;

  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({ type: 'varchar', length: 50 })
  type!: string;

  @Column({ type: 'int', unsigned: true })
  size!: number;

  @Column({ name: 'storage_name', type: 'char', length: 36 })
  @Index('uq_files_storage_name', { unique: true })
  storageName!: string;
}
