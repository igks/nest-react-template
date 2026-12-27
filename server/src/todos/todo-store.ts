import type { TodoCursor } from './todo-cursor.js';
import type { Todo } from './todo.js';

export abstract class TodoStore {
  // Newest first, starting after the given position.
  abstract list(limit: number, after?: TodoCursor): Promise<Todo[]>;
  abstract create(title: string): Promise<Todo>;
  abstract setDone(id: number, done: boolean): Promise<Todo | null>;
  abstract remove(id: number): Promise<boolean>;
}
