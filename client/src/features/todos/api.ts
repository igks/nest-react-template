import { send } from '../../lib/http';

export interface Todo {
  id: number;
  title: string;
  done: boolean;
  createdAt: string;
}

export async function listTodos(): Promise<Todo[]> {
  return (await send('/todos')).json();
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
