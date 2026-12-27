import { Injectable } from '@nestjs/common';
import { TodoStore } from '../../src/todos/todo-store.js';
import type { Todo } from '../../src/todos/todo.js';

@Injectable()
export class InMemoryTodoStore extends TodoStore {
  private todos: Todo[] = [];
  private nextId = 1;

  async list(): Promise<Todo[]> {
    return this.todos.map((todo) => ({ ...todo }));
  }

  async create(title: string): Promise<Todo> {
    const todo: Todo = {
      id: this.nextId++,
      title,
      done: false,
      createdAt: new Date(),
    };
    this.todos.unshift(todo);
    return { ...todo };
  }

  async setDone(id: number, done: boolean): Promise<Todo | null> {
    const todo = this.todos.find((item) => item.id === id);
    if (!todo) {
      return null;
    }
    todo.done = done;
    return { ...todo };
  }

  async remove(id: number): Promise<boolean> {
    const before = this.todos.length;
    this.todos = this.todos.filter((todo) => todo.id !== id);
    return this.todos.length < before;
  }
}
