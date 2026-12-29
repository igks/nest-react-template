import { useSyncExternalStore } from 'react';
import { getAccessToken, setAccessToken } from './access-token';
import type { components } from './api-schema';
import { HttpError, request, type RequestOptions } from './http';
import { SessionStatus } from './session-status';

type Schemas = components['schemas'];

export type RegistrationMethod = Schemas['Registration']['method'];

const loggedOutMessage = 'logged-out';

let status: SessionStatus = SessionStatus.Loading;
let logouts = 0;
let refreshing: Promise<void> | undefined;
const listeners = new Set<() => void>();
const otherTabs = new BroadcastChannel('session');

otherTabs.addEventListener('message', ({ data }) => {
  if (data === loggedOutMessage) {
    endSession();
  }
});

export function useSessionStatus(): SessionStatus {
  return useSyncExternalStore(subscribe, () => status);
}

export function restoreSession(): void {
  update(SessionStatus.Loading, null);
  refresh().catch(() => {});
}

export function logIn(credentials: Schemas['LoginDto']): Promise<void> {
  return startSession('login', credentials);
}

export async function loadRegistrationMethod(): Promise<RegistrationMethod> {
  const response = await send('/auth/registration');
  const { method } = (await response.json()) as Schemas['Registration'];
  return method;
}

export async function requestRegistrationLink(
  request: Schemas['RegistrationLinkDto'],
): Promise<void> {
  await postAuth('registration-link', request);
}

export function register(account: Schemas['RegisterDto']): Promise<void> {
  return startSession('register', account);
}

export function completeRegistration(
  account: Required<Schemas['RegisterDto']>,
): Promise<void> {
  return oneTabAtATime(async () => {
    const login = await readLogin(await postAuth('register', account));
    endSessionInAllTabs();
    startLogin(login);
  });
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
    endSessionInAllTabs();
  });
}

export function changePassword(
  passwords: Schemas['ChangePasswordDto'],
): Promise<void> {
  return oneTabAtATime(async () => {
    await postAsUser('change-password', passwords);
    if (status === SessionStatus.MustChangePassword) {
      update(SessionStatus.LoggedIn, null);
    }
  });
}

export async function requestResetLink(
  request: Schemas['ForgotPasswordDto'],
): Promise<void> {
  await postAuth('forgot-password', request);
}

export function resetPassword(
  reset: Schemas['ResetPasswordDto'],
): Promise<void> {
  return oneTabAtATime(async () => {
    await postAuth('reset-password', reset);
    endSessionInAllTabs();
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
  const logoutsBefore = logouts;
  refreshing ??= oneTabAtATime(() => renewAccessToken(logoutsBefore)).finally(
    () => {
      refreshing = undefined;
    },
  );
  return refreshing;
}

async function renewAccessToken(logoutsBefore: number): Promise<void> {
  try {
    const login = await readLogin(await postAuth('refresh'));
    if (logouts !== logoutsBefore) {
      throw new HttpError(401, { message: 'Login required' });
    }
    startLogin(login);
  } catch (error) {
    if (isLoginRequired(error)) {
      update(SessionStatus.LoggedOut, null);
    } else if (status === SessionStatus.Loading) {
      update(SessionStatus.Unreachable, null);
    }
    throw error;
  }
}

function startSession(path: string, body: unknown): Promise<void> {
  return oneTabAtATime(async () =>
    startLogin(await readLogin(await postAuth(path, body))),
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
  await renewAccessToken(logouts);
  return post();
}

function endSessionInAllTabs(): void {
  endSession();
  otherTabs.postMessage(loggedOutMessage);
}

function endSession(): void {
  logouts++;
  update(SessionStatus.LoggedOut, null);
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

function readLogin(response: Response): Promise<Schemas['AccessTokenBody']> {
  return response.json();
}

function startLogin({
  accessToken,
  mustChangePassword,
}: Schemas['AccessTokenBody']): void {
  update(
    mustChangePassword
      ? SessionStatus.MustChangePassword
      : SessionStatus.LoggedIn,
    accessToken,
  );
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

function update(next: SessionStatus, accessToken: string | null): void {
  setAccessToken(accessToken);
  status = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
