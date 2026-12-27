type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export async function send(
  path: string,
  method: HttpMethod = 'GET',
  body?: unknown,
): Promise<Response> {
  const response = await fetch(`/api${path}`, {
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
