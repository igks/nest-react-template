import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TodoStore } from './todo-store.js';
import { TodoEntity } from './todo.entity.js';
import type { Todo } from './todo.js';

@Injectable()
export class MysqlTodoStore extends TodoStore {
  constructor(
    @InjectRepository(TodoEntity)
    private readonly todos: Repository<TodoEntity>,
  ) {
    super();
  }

  list(): Promise<Todo[]> {
    return this.todos.find({ order: { createdAt: 'DESC', id: 'DESC' } });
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
