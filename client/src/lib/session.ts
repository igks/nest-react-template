import { useSyncExternalStore } from 'react';
import { getAccessToken, setAccessToken } from './access-token';
import type { components } from './api-schema';
import { HttpError, request, type RequestOptions } from './http';

type Schemas = components['schemas'];
type Status = 'loading' | 'logged-in' | 'logged-out' | 'unreachable';

let status: Status = 'loading';
let logouts = 0;
let refreshing: Promise<void> | undefined;
const listeners = new Set<() => void>();
const otherTabs = new BroadcastChannel('session');

otherTabs.addEventListener('message', ({ data }) => {
  if (data === 'logged-out') {
    endSession();
  }
});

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

export function logOut(): Promise<void> {
  return oneTabAtATime(async () => {
    try {
      await postAsUser('logout');
    } catch (error) {
      if (!isLoginRequired(error)) {
        throw error;
      }
    }
    endSession();
    otherTabs.postMessage('logged-out');
  });
}

export function changePassword(
  passwords: Schemas['ChangePasswordDto'],
): Promise<void> {
  return oneTabAtATime(async () => {
    await postAsUser('change-password', passwords);
  });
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
  return request(path, { method, headers: authorization(token), body });
}

function refresh(): Promise<void> {
  refreshing ??= oneTabAtATime(renewAccessToken).finally(() => {
    refreshing = undefined;
  });
  return refreshing;
}

async function renewAccessToken(): Promise<void> {
  const logoutsBefore = logouts;
  try {
    const accessToken = await readToken(await postAuth('refresh'));
    if (logouts !== logoutsBefore) {
      throw new HttpError(401, { message: 'Login required' });
    }
    update('logged-in', accessToken);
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
  return oneTabAtATime(async () =>
    update('logged-in', await readToken(await postAuth(path, body))),
  );
}

async function postAsUser(path: string, body?: unknown): Promise<Response> {
  const post = () => postAuth(path, body, authorization(getAccessToken()));
  try {
    return await post();
  } catch (error) {
    if (!isLoginRequired(error)) {
      throw error;
    }
  }
  await renewAccessToken();
  return post();
}

function endSession(): void {
  logouts++;
  update('logged-out', null);
}

function postAuth(
  path: string,
  body?: unknown,
  extraHeaders?: Record<string, string>,
): Promise<Response> {
  const headers = { ...extraHeaders, 'X-CSRF': '1' };
  return request(`/auth/${path}`, {
    method: 'POST',
    headers,
    body,
    keepalive: true,
  });
}

async function readToken(response: Response): Promise<string> {
  const { accessToken }: Schemas['AccessTokenBody'] = await response.json();
  return accessToken;
}

function authorization(
  token: string | null,
): Record<string, string> | undefined {
  return token ? { Authorization: `Bearer ${token}` } : undefined;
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
