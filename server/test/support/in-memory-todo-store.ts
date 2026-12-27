import { Injectable } from '@nestjs/common';
import { TodoStore } from '../../src/todos/todo-store.js';
import type { TodoCursor } from '../../src/todos/todo-cursor.js';
import type { Todo } from '../../src/todos/todo.js';

@Injectable()
export class InMemoryTodoStore extends TodoStore {
  private todos: { userId: number; todo: Todo }[] = [];
  private nextId = 1;

  async list(
    userId: number,
    limit: number,
    after?: TodoCursor,
  ): Promise<Todo[]> {
    return this.todos
      .filter((row) => row.userId === userId)
      .filter(({ todo }) => !after || todo.id < after.id)
      .slice(0, limit)
      .map(({ todo }) => ({ ...todo }));
  }

  async create(userId: number, title: string): Promise<Todo> {
    const todo: Todo = {
      id: this.nextId++,
      title,
      done: false,
      createdAt: new Date(),
    };
    this.todos.unshift({ userId, todo });
    return { ...todo };
  }

  async setDone(
    userId: number,
    id: number,
    done: boolean,
  ): Promise<Todo | null> {
    const row = this.find(userId, id);
    if (!row) {
      return null;
    }
    row.todo.done = done;
    return { ...row.todo };
  }

  async remove(userId: number, id: number): Promise<boolean> {
    const row = this.find(userId, id);
    this.todos = this.todos.filter((item) => item !== row);
    return row !== undefined;
  }

  private find(userId: number, id: number) {
    return this.todos.find(
      (row) => row.userId === userId && row.todo.id === id,
    );
  }
}
