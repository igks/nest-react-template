import type { components } from '../../lib/api-schema';
import { send } from '../../lib/session';

type Schemas = components['schemas'];
export type Todo = Schemas['Todo'];
export type TodoPage = Schemas['TodoPage'];

export async function listTodos(cursor?: string): Promise<TodoPage> {
  const query = cursor ? `?${new URLSearchParams({ cursor })}` : '';
  return (await send(`/todos${query}`)).json();
}

export async function createTodo(title: string): Promise<Todo> {
  const body: Schemas['CreateTodoDto'] = { title };
  return (await send('/todos', 'POST', body)).json();
}

export async function setTodoDone(id: number, done: boolean): Promise<Todo> {
  const body: Schemas['UpdateTodoDto'] = { done };
  return (await send(`/todos/${id}`, 'PATCH', body)).json();
}

export async function deleteTodo(id: number): Promise<void> {
  await send(`/todos/${id}`, 'DELETE');
}
