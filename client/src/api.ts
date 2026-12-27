export interface Todo {
  id: number;
  title: string;
  done: boolean;
  createdAt: string;
}

async function send(
  path: string,
  method: string,
  body?: unknown,
): Promise<Response> {
  const response = await fetch(`/api/todos${path}`, {
    method,
    headers:
      body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`Request failed with status ${response.status}`);
  }
  return response;
}

export async function listTodos(): Promise<Todo[]> {
  return (await send('', 'GET')).json();
}

export async function createTodo(title: string): Promise<Todo> {
  return (await send('', 'POST', { title })).json();
}

export async function setTodoDone(id: number, done: boolean): Promise<Todo> {
  return (await send(`/${id}`, 'PATCH', { done })).json();
}

export async function deleteTodo(id: number): Promise<void> {
  await send(`/${id}`, 'DELETE');
}
