import {
  Column,
  Entity,
  ForeignKey,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { UserEntity } from '../users/user.entity.js';
import type { Todo } from './todo.js';

@Entity('todos')
@Index('idx_todos_user_id_created_at_id', ['userId', 'createdAt', 'id'])
export class TodoEntity implements Todo {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id!: number;

  @Column({ name: 'user_id', type: 'int', unsigned: true, select: false })
  @ForeignKey(() => UserEntity, {
    name: 'fk_todos_user_id',
    onDelete: 'CASCADE',
  })
  userId!: number;

  @Column({ type: 'varchar', length: 200 })
  title!: string;

  @Column({ type: 'boolean', default: false })
  done!: boolean;

  @Column({
    name: 'created_at',
    type: 'datetime',
    precision: 3,
    default: () => '(UTC_TIMESTAMP(3))',
  })
  createdAt!: Date;
}
