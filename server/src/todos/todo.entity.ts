import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import type { Todo } from './todo.js';

@Entity('todos')
@Index('idx_todos_created_at_id', ['createdAt', 'id'])
export class TodoEntity implements Todo {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id!: number;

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
