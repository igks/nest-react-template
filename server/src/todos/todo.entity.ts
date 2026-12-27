import { Column, Entity, Index } from 'typeorm';
import { AuditableEntity } from '../database/auditable-entity.js';
import type { Todo } from './todo.js';

@Entity('todos')
@Index('idx_todos_created_at_id', ['createdAt', 'id'])
export class TodoEntity extends AuditableEntity implements Todo {
  @Column({ type: 'varchar', length: 200 })
  title!: string;

  @Column({ type: 'boolean', default: false })
  done!: boolean;
}
