import { Column, Entity, ForeignKey, Index } from 'typeorm';
import { AuditableEntity } from '../database/auditable-entity.js';
import { UserEntity } from '../users/user.entity.js';
import type { Todo } from './todo.js';

@Entity('todos')
@Index('idx_todos_user_id_created_at_id', ['userId', 'createdAt', 'id'])
export class TodoEntity extends AuditableEntity implements Todo {
  @Column({ name: 'user_id', type: 'int', unsigned: true })
  @ForeignKey(() => UserEntity, {
    name: 'fk_todos_user_id',
    onDelete: 'CASCADE',
  })
  userId!: number;

  @Column({ type: 'varchar', length: 200 })
  title!: string;

  @Column({ type: 'boolean', default: false })
  done!: boolean;
}
