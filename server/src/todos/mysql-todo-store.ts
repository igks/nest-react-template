import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TodoStore } from './todo-store.js';
import { TodoEntity } from './todo.entity.js';
import type { TodoCursor } from './todo-cursor.js';
import type { Todo } from './todo.js';

@Injectable()
export class MysqlTodoStore extends TodoStore {
  constructor(
    @InjectRepository(TodoEntity)
    private readonly todos: Repository<TodoEntity>,
  ) {
    super();
  }

  list(limit: number, after?: TodoCursor): Promise<Todo[]> {
    const query = this.todos
      .createQueryBuilder('todo')
      .orderBy('todo.createdAt', 'DESC')
      .addOrderBy('todo.id', 'DESC')
      .limit(limit);
    if (after) {
      // The first condition lets MySQL jump to the right place in the index.
      query
        .where('todo.createdAt <= :createdAt', after)
        .andWhere('(todo.createdAt < :createdAt OR todo.id < :id)', after);
    }
    return query.getMany();
  }

  async create(title: string): Promise<Todo> {
    const { id } = await this.todos.save({ title });
    return this.todos.findOneByOrFail({ id });
  }

  async setDone(id: number, done: boolean): Promise<Todo | null> {
    await this.todos.update({ id }, { done });
    return this.todos.findOneBy({ id });
  }

  async remove(id: number): Promise<boolean> {
    const result = await this.todos.delete({ id });
    return (result.affected ?? 0) > 0;
  }
}
