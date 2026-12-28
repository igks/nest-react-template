import { Injectable } from '@nestjs/common';
import { TodoStore } from '../../src/todos/todo-store.js';
import type { TodoCursor } from '../../src/todos/todo-cursor.js';
import type { Todo } from '../../src/todos/todo.js';

@Injectable()
export class InMemoryTodoStore extends TodoStore {
  private todos: (Todo & { userId: number })[] = [];
  private nextId = 1;

  async list(
    userId: number,
    limit: number,
    after?: TodoCursor,
  ): Promise<Todo[]> {
    return this.todos
      .filter((todo) => todo.userId === userId)
      .filter((todo) => !after || todo.id < after.id)
      .slice(0, limit)
      .map(toTodo);
  }

  async create(userId: number, title: string): Promise<Todo> {
    const todo = {
      userId,
      id: this.nextId++,
      title,
      done: false,
      createdAt: new Date(),
    };
    this.todos.unshift(todo);
    return toTodo(todo);
  }

  async setDone(
    userId: number,
    id: number,
    done: boolean,
  ): Promise<Todo | null> {
    const todo = this.todos.find(
      (item) => item.id === id && item.userId === userId,
    );
    if (!todo) {
      return null;
    }
    todo.done = done;
    return toTodo(todo);
  }

  async remove(userId: number, id: number): Promise<boolean> {
    const before = this.todos.length;
    this.todos = this.todos.filter(
      (todo) => todo.id !== id || todo.userId !== userId,
    );
    return this.todos.length < before;
  }
}

function toTodo({ id, title, done, createdAt }: Todo): Todo {
  return { id, title, done, createdAt };
}
