import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { Todo } from './todo.js';

@Entity('todos')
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
