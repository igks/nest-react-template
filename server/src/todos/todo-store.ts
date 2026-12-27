import type { Todo } from './todo.js';

export abstract class TodoStore {
  abstract list(): Promise<Todo[]>;
  abstract create(title: string): Promise<Todo>;
  abstract setDone(id: number, done: boolean): Promise<Todo | null>;
  abstract remove(id: number): Promise<boolean>;
}
