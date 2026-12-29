import type { ListPosition } from '../http/paging.js';
import type { Todo } from './todo.js';

export abstract class TodoStore {
  // Newest first, starting after the given position.
  abstract list(
    userId: number,
    limit: number,
    after?: ListPosition,
  ): Promise<Todo[]>;
  abstract create(userId: number, title: string): Promise<Todo>;
  abstract setDone(
    userId: number,
    id: number,
    done: boolean,
  ): Promise<Todo | null>;
  abstract remove(userId: number, id: number): Promise<boolean>;
}
