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

  list(userId: number, limit: number, after?: TodoCursor): Promise<Todo[]> {
    const query = this.todos
      .createQueryBuilder('todo')
      .where('todo.userId = :userId', { userId })
      .orderBy('todo.createdAt', 'DESC')
      .addOrderBy('todo.id', 'DESC')
      .limit(limit);
    if (after) {
      // The first condition lets MySQL jump to the right place in the index.
      query
        .andWhere('todo.createdAt <= :createdAt', after)
        .andWhere('(todo.createdAt < :createdAt OR todo.id < :id)', after);
    }
    return query.getMany();
  }

  async create(userId: number, title: string): Promise<Todo> {
    const { id } = await this.todos.save({ userId, title });
    return this.todos.findOneByOrFail({ id });
  }

  async setDone(
    userId: number,
    id: number,
    done: boolean,
  ): Promise<Todo | null> {
    await this.todos.update({ id, userId }, { done });
    return this.todos.findOneBy({ id, userId });
  }

  async remove(userId: number, id: number): Promise<boolean> {
    const result = await this.todos.delete({ id, userId });
    return (result.affected ?? 0) > 0;
  }
}
