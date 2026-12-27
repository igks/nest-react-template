import { Injectable, NotFoundException } from '@nestjs/common';
import { TodoStore } from './todo-store.js';
import type { Todo } from './todo.js';

@Injectable()
export class TodosService {
  constructor(private readonly store: TodoStore) {}

  list(): Promise<Todo[]> {
    return this.store.list();
  }

  create(title: string): Promise<Todo> {
    return this.store.create(title);
  }

  async setDone(id: number, done: boolean): Promise<Todo> {
    const todo = await this.store.setDone(id, done);
    if (!todo) {
      throw new NotFoundException('Todo not found');
    }
    return todo;
  }

  async remove(id: number): Promise<void> {
    if (!(await this.store.remove(id))) {
      throw new NotFoundException('Todo not found');
    }
  }
}
