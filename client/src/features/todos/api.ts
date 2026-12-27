import { send } from '../../lib/http';

export interface Todo {
  id: number;
  title: string;
  done: boolean;
  createdAt: string;
}

export interface TodoPage {
  items: Todo[];
  nextCursor: string | null;
}

export async function listTodos(cursor?: string): Promise<TodoPage> {
  const query = cursor ? `?${new URLSearchParams({ cursor })}` : '';
  return (await send(`/todos${query}`)).json();
}

export async function createTodo(title: string): Promise<Todo> {
  return (await send('/todos', 'POST', { title })).json();
}

export async function setTodoDone(id: number, done: boolean): Promise<Todo> {
  return (await send(`/todos/${id}`, 'PATCH', { done })).json();
}

export async function deleteTodo(id: number): Promise<void> {
  await send(`/todos/${id}`, 'DELETE');
}
