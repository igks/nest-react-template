import { useSyncExternalStore } from 'react';
import { getAccessToken, setAccessToken } from './access-token';
import type { components } from './api-schema';
import { HttpError, request, type RequestOptions } from './http';

type Schemas = components['schemas'];
type Status = 'loading' | 'logged-in' | 'logged-out' | 'unreachable';
type Message = 'logged-in' | 'logged-out';

let status: Status = 'loading';
let refreshing: Promise<void> | undefined;
const listeners = new Set<() => void>();

const otherTabs = new BroadcastChannel('session');
otherTabs.onmessage = ({ data }: MessageEvent<Message>) => {
  if (data === 'logged-out') {
    update('logged-out', null);
  } else {
    restoreSession();
  }
};

export function useSessionStatus(): Status {
  return useSyncExternalStore(subscribe, () => status);
}

export function restoreSession(): void {
  update('loading', null);
  refresh().catch(() => {});
}

export function refresh(): Promise<void> {
  refreshing ??= oneTabAtATime(renewAccessToken).finally(() => {
    refreshing = undefined;
  });
  return refreshing;
}

export function logIn(credentials: Schemas['LoginDto']): Promise<void> {
  return startSession('login', credentials);
}

export function register(account: Schemas['RegisterDto']): Promise<void> {
  return startSession('register', account);
}

export async function logOut(): Promise<void> {
  await oneTabAtATime(() => auth('logout'));
  update('logged-out', null);
  tellOtherTabs('logged-out');
}

export async function changePassword(
  body: Schemas['ChangePasswordDto'],
): Promise<void> {
  await send('/auth/change-password', 'POST', body);
}

export async function send(
  path: string,
  method: RequestOptions['method'] = 'GET',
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
  const headers = { Authorization: `Bearer ${token}`, 'X-CSRF': '1' };
  return request(path, { method, headers, body });
}

function auth(path: string, body?: unknown): Promise<Response> {
  const headers = { 'X-CSRF': '1' };
  return request(`/auth/${path}`, { method: 'POST', headers, body });
}

async function startSession(path: string, body: unknown): Promise<void> {
  await oneTabAtATime(async () => receiveToken(await auth(path, body)));
  tellOtherTabs('logged-in');
}

async function renewAccessToken(): Promise<void> {
  try {
    await receiveToken(await auth('refresh'));
  } catch (error) {
    if (isLoginRequired(error)) {
      update('logged-out', null);
    } else if (status === 'loading') {
      update('unreachable', null);
    }
    throw error;
  }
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

function tellOtherTabs(message: Message): void {
  otherTabs.postMessage(message);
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
