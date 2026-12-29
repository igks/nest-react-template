import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TodoStore } from './todo-store.js';
import { TodoEntity } from './todo.entity.js';
import type { ListPosition } from '../http/paging.js';
import type { Todo } from './todo.js';

@Injectable()
export class MysqlTodoStore extends TodoStore {
  constructor(
    @InjectRepository(TodoEntity)
    private readonly todos: Repository<TodoEntity>,
  ) {
    super();
  }

  async list(
    userId: number,
    limit: number,
    after?: ListPosition,
  ): Promise<Todo[]> {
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
    return (await query.getMany()).map(toTodo);
  }

  async create(userId: number, title: string): Promise<Todo> {
    const { id } = await this.todos.save({ title, userId, createdBy: userId });
    const todo = await this.todos.findOneByOrFail({ id });
    return toTodo(todo);
  }

  async setDone(
    userId: number,
    id: number,
    done: boolean,
  ): Promise<Todo | null> {
    await this.todos.update({ id, userId }, { done, updatedBy: userId });
    const todo = await this.todos.findOneBy({ id, userId });
    return todo && toTodo(todo);
  }

  async remove(userId: number, id: number): Promise<boolean> {
    const result = await this.todos.delete({ id, userId });
    return (result.affected ?? 0) > 0;
  }
}

function toTodo({ id, title, done, createdAt }: TodoEntity): Todo {
  return { id, title, done, createdAt };
}
