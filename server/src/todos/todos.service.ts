import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TodoStore } from './todo-store.js';
import { decodeCursor, encodeCursor } from './todo-cursor.js';
import type { Todo, TodoPage } from './todo.js';

@Injectable()
export class TodosService {
  constructor(private readonly store: TodoStore) {}

  async list(
    userId: number,
    limit: number,
    cursor?: string,
  ): Promise<TodoPage> {
    const after = cursor === undefined ? undefined : decodeCursor(cursor);
    if (after === null) {
      throw new BadRequestException('Invalid cursor');
    }
    // One more than asked for, to know whether there is a next page.
    const found = await this.store.list(userId, limit + 1, after);
    const items = found.slice(0, limit);
    const last = items.at(-1);
    const more = found.length > limit && last !== undefined;
    return { items, nextCursor: more ? encodeCursor(last) : null };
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
