import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('users')
export class UserEntity {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id!: number;

  @Column({ type: 'varchar', length: 254, collation: 'utf8mb4_bin' })
  @Index('uq_users_email', { unique: true })
  email!: string;

  @Column({ name: 'password_hash', type: 'varchar', length: 255 })
  passwordHash!: string;

  @Column({
    name: 'created_at',
    type: 'datetime',
    precision: 3,
    default: () => '(UTC_TIMESTAMP(3))',
  })
  createdAt!: Date;
}
