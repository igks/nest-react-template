import { Injectable, NotFoundException } from '@nestjs/common';
import { readCursor, toPage } from '../http/paging.js';
import { TodoStore } from './todo-store.js';
import type { Todo, TodoPage } from './todo.js';

@Injectable()
export class TodosService {
  constructor(private readonly store: TodoStore) {}

  async list(
    userId: number,
    limit: number,
    cursor?: string,
  ): Promise<TodoPage> {
    const after = readCursor(cursor);
    const found = await this.store.list(userId, limit + 1, after);
    return toPage(found, limit);
  }

  create(userId: number, title: string): Promise<Todo> {
    return this.store.create(userId, title);
  }

  async setDone(userId: number, id: number, done: boolean): Promise<Todo> {
    const todo = await this.store.setDone(userId, id, done);
    if (!todo) {
      throw new NotFoundException('Todo not found');
    }
    return todo;
  }

  async remove(userId: number, id: number): Promise<void> {
    if (!(await this.store.remove(userId, id))) {
      throw new NotFoundException('Todo not found');
    }
  }
}
