import { useSyncExternalStore } from 'react';
import { getAccessToken, setAccessToken } from './access-token';
import type { components } from './api-schema';
import { HttpError, request, type RequestOptions } from './http';

type Schemas = components['schemas'];
type Status = 'loading' | 'logged-in' | 'logged-out' | 'unreachable';

let status: Status = 'loading';
let refreshing: Promise<void> | undefined;
const listeners = new Set<() => void>();

export function useSessionStatus(): Status {
  return useSyncExternalStore(subscribe, () => status);
}

export function restoreSession(): void {
  update('loading', null);
  refresh().catch(() => {});
}

export function logIn(credentials: Schemas['LoginDto']): Promise<void> {
  return startSession('login', credentials);
}

export function register(account: Schemas['RegisterDto']): Promise<void> {
  return startSession('register', account);
}

export async function send(
  path: string,
  method?: RequestOptions['method'],
  body?: unknown,
): Promise<Response> {
  const token = getAccessToken();
  try {
    return await sendWith(token, path, method, body);
  } catch (error) {
    if (!isLoginRequired(error)) {
      throw error;
    }
  }
  if (getAccessToken() === token) {
    await refresh();
  }
  return sendWith(getAccessToken(), path, method, body);
}

function sendWith(
  token: string | null,
  path: string,
  method: RequestOptions['method'],
  body: unknown,
): Promise<Response> {
  const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
  return request(path, { method, headers, body });
}

function refresh(): Promise<void> {
  refreshing ??= oneTabAtATime(renewAccessToken).finally(() => {
    refreshing = undefined;
  });
  return refreshing;
}

async function renewAccessToken(): Promise<void> {
  try {
    await receiveToken(await postAuth('refresh'));
  } catch (error) {
    if (isLoginRequired(error)) {
      update('logged-out', null);
    } else if (status === 'loading') {
      update('unreachable', null);
    }
    throw error;
  }
}

function startSession(path: string, body: unknown): Promise<void> {
  return oneTabAtATime(async () => receiveToken(await postAuth(path, body)));
}

function postAuth(path: string, body?: unknown): Promise<Response> {
  const headers = { 'X-CSRF': '1' };
  return request(`/auth/${path}`, {
    method: 'POST',
    headers,
    body,
    keepalive: true,
  });
}

async function receiveToken(response: Response): Promise<void> {
  const { accessToken }: Schemas['AccessTokenBody'] = await response.json();
  update('logged-in', accessToken);
}

function oneTabAtATime<T>(action: () => Promise<T>): Promise<T> {
  return 'locks' in navigator
    ? navigator.locks.request('session', action)
    : action();
}

function isLoginRequired(error: unknown): boolean {
  return error instanceof HttpError && error.status === 401;
}

function update(next: Status, accessToken: string | null): void {
  setAccessToken(accessToken);
  status = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
