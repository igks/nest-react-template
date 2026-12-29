import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { request } from './http';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('request', () => {
  it('sends a GET request without a body to the API', async () => {
    const response = new Response('[]');
    fetchMock.mockResolvedValue(response);

    expect(await request('/todos')).toBe(response);
    expect(fetchMock).toHaveBeenCalledWith('/api/todos', {
      method: 'GET',
      headers: {},
      body: undefined,
    });
  });

  it('sends a body as JSON', async () => {
    fetchMock.mockResolvedValue(new Response('{}'));

    await request('/todos/1', { method: 'PATCH', body: { done: false } });

    expect(fetchMock).toHaveBeenCalledWith('/api/todos/1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: '{"done":false}',
    });
  });

  it('leaves the type of a form to the browser', async () => {
    fetchMock.mockResolvedValue(new Response('{}'));
    const body = new FormData();

    await request('/example', { method: 'POST', body });

    expect(fetchMock).toHaveBeenCalledWith('/api/example', {
      method: 'POST',
      headers: {},
      body,
    });
  });

  it('fails when the API answers with an error', async () => {
    const body = { statusCode: 400, message: 'Refused', details: ['why'] };
    fetchMock.mockResolvedValue(Response.json(body, { status: 400 }));
    await expect(
      request('/todos/1', { method: 'DELETE' }),
    ).rejects.toMatchObject({
      status: 400,
      message: 'Refused',
      details: ['why'],
    });
  });

  it('fails with the status when the error is not JSON', async () => {
    fetchMock.mockResolvedValue(new Response('<html>', { status: 502 }));
    await expect(request('/todos')).rejects.toThrow('502');
  });

  it('fails when the API cannot be reached', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(request('/todos')).rejects.toThrow('Failed to fetch');
  });
});
