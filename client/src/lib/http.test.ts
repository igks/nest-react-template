import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { send } from './http';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('send', () => {
  it('sends a GET request without a body to the API', async () => {
    const response = new Response('[]');
    fetchMock.mockResolvedValue(response);

    expect(await send('/todos')).toBe(response);
    expect(fetchMock).toHaveBeenCalledWith('/api/todos', {
      method: 'GET',
      headers: undefined,
      body: undefined,
    });
  });

  it('sends a body as JSON', async () => {
    fetchMock.mockResolvedValue(new Response('{}'));

    await send('/todos/1', 'PATCH', { done: false });

    expect(fetchMock).toHaveBeenCalledWith('/api/todos/1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: '{"done":false}',
    });
  });

  it('fails when the API answers with an error', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 404 }));
    await expect(send('/todos/1', 'DELETE')).rejects.toThrow('404');
  });

  it('fails when the API cannot be reached', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(send('/todos')).rejects.toThrow('Failed to fetch');
  });
});
