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

  async list(limit: number, after?: TodoCursor): Promise<Todo[]> {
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
    return (await query.getMany()).map(toTodo);
  }

  async create(title: string): Promise<Todo> {
    const { id } = await this.todos.save({ title });
    const todo = await this.todos.findOneByOrFail({ id });
    return toTodo(todo);
  }

  async setDone(id: number, done: boolean): Promise<Todo | null> {
    await this.todos.update({ id }, { done });
    const todo = await this.todos.findOneBy({ id });
    return todo && toTodo(todo);
  }

  async remove(id: number): Promise<boolean> {
    const result = await this.todos.delete({ id });
    return (result.affected ?? 0) > 0;
  }
}

function toTodo({ id, title, done, createdAt }: TodoEntity): Todo {
  return { id, title, done, createdAt };
}
