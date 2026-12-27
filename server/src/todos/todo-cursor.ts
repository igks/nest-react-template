import type { Todo } from './todo.js';

// The position of a todo in the list, which is sorted by both fields.
export type TodoCursor = Pick<Todo, 'createdAt' | 'id'>;

export function encodeCursor({ createdAt, id }: TodoCursor): string {
  return Buffer.from(`${createdAt.getTime()}_${id}`).toString('base64url');
}

export function decodeCursor(text: string): TodoCursor | null {
  const plain = Buffer.from(text, 'base64url').toString();
  const match = /^(\d{1,14})_(\d{1,10})$/.exec(plain);
  return match
    ? { createdAt: new Date(Number(match[1])), id: Number(match[2]) }
    : null;
}
