import { vi } from 'vitest';

interface Registration {
  email: string;
  password: string;
  token?: string;
}

export class FakeBrowser {
  cookie: string | null = null;
  online = true;
  reused = false;
  acceptAccessTokens = true;
  temporaryPassword = false;
  refreshAnswers: Promise<void> = Promise.resolve();
  registerAnswers: Promise<void> = Promise.resolve();
  linkRefusal: { status: number; message: string } | null = null;
  registrationMethod: 'link' | 'password' | 'closed' = 'password';
  readonly answers = new Map<string, (body: RequestInit['body']) => Response>();
  readonly resetLinkEmails: string[] = [];
  readonly registrationLinkEmails: string[] = [];
  readonly passwordResets: { token: string; newPassword: string }[] = [];
  readonly registrations: Registration[] = [];
  readonly requests: string[] = [];
  private current: string | null = null;
  private count = 0;
  private readonly accessTokens = new Set<string>();
  private readonly limitedTokens = new Set<string>();

  logIn(): void {
    this.cookie = this.current = `refresh-${++this.count}`;
  }

  endSession(): void {
    this.current = null;
    this.accessTokens.clear();
  }

  expireAccessTokens(): void {
    this.accessTokens.clear();
  }

  countRequests(path: string): number {
    return this.requests.filter((request) => request === path).length;
  }

  install(): void {
    vi.stubGlobal('fetch', this.fetch);
    vi.stubGlobal('BroadcastChannel', fakeBroadcastChannel());
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: fakeLocks(),
    });
  }

  private readonly fetch = async (
    path: string,
    init: RequestInit,
  ): Promise<Response> => {
    const sentCookie = this.cookie;
    const headers = new Headers(init.headers);
    this.requests.push(path);
    await pause();
    if (!this.online) {
      throw new TypeError('Failed to fetch');
    }
    if (
      init.method === 'POST' &&
      isAuth(path) &&
      headers.get('X-CSRF') !== '1'
    ) {
      return answer(403, { message: 'Request from another site' });
    }
    const response = this.respond(
      init.method,
      path,
      headers,
      sentCookie,
      init.body,
    );
    await pause();
    if (path === '/api/auth/refresh') {
      await this.refreshAnswers;
    }
    if (path === '/api/auth/register') {
      await this.registerAnswers;
    }
    return response;
  };

  private respond(
    method: string | undefined,
    path: string,
    headers: Headers,
    sentCookie: string | null,
    body: RequestInit['body'],
  ): Response {
    switch (path) {
      case '/api/auth/login':
        if (String(body).includes('wrong')) {
          return answer(401, { message: 'Wrong email or password' });
        }
        this.logIn();
        return this.newAccessToken();
      case '/api/auth/register':
        return this.register(JSON.parse(String(body)));
      case '/api/auth/forgot-password':
        return this.sendLink(this.resetLinkEmails, JSON.parse(String(body)));
      case '/api/auth/registration':
        return answer(200, { method: this.registrationMethod });
      case '/api/auth/registration-link':
        return this.sendLink(
          this.registrationLinkEmails,
          JSON.parse(String(body)),
        );
      case '/api/auth/reset-password':
        return this.resetPassword(JSON.parse(String(body)));
      case '/api/auth/refresh':
        if (!sentCookie || sentCookie !== this.current) {
          this.reused ||= sentCookie !== null && this.current !== null;
          this.endSession();
          return answer(401, { message: 'Login required' });
        }
        this.logIn();
        return this.newAccessToken();
    }
    const token = headers.get('Authorization')?.replace('Bearer ', '');
    if (!this.acceptAccessTokens || !token || !this.accessTokens.has(token)) {
      return answer(401, { message: 'Login required' });
    }
    if (path === '/api/auth/logout') {
      this.cookie = this.current = null;
      return new Response(null, { status: 204 });
    }
    if (path === '/api/auth/change-password') {
      const { currentPassword, newPassword } = JSON.parse(String(body));
      if (currentPassword === 'wrong password') {
        return answer(403, { message: 'The current password is wrong' });
      }
      if (newPassword === '123456789012') {
        return answer(400, {
          message: 'Validation failed',
          details: ['newPassword is too common'],
        });
      }
      this.temporaryPassword = false;
      return new Response(null, { status: 204 });
    }
    if (this.limitedTokens.has(token)) {
      return answer(403, { message: 'Change your password first' });
    }
    const other = this.answers.get(`${method} ${path}`);
    return other?.(body) ?? answer(200, { items: [], nextCursor: null });
  }

  private sendLink(emails: string[], { email }: { email: string }): Response {
    if (this.linkRefusal) {
      const { status, message } = this.linkRefusal;
      return answer(status, { message });
    }
    emails.push(email);
    return new Response(null, { status: 202 });
  }

  private register(registration: Registration): Response {
    if (registration.password === '123456789012') {
      return answer(400, {
        message: 'Validation failed',
        details: ['password is too common'],
      });
    }
    if (registration.token === 'used') {
      return answer(400, {
        message: 'This link no longer works. Ask for a new one.',
      });
    }
    if (registration.email.startsWith('taken')) {
      return answer(409, { message: 'This email already has an account' });
    }
    this.registrations.push(registration);
    this.logIn();
    return this.newAccessToken();
  }

  private resetPassword(reset: {
    token: string;
    newPassword: string;
  }): Response {
    if (reset.token === 'used') {
      return answer(400, {
        message: 'This link no longer works. Ask for a new one.',
      });
    }
    if (reset.newPassword === '123456789012') {
      return answer(400, {
        message: 'Validation failed',
        details: ['newPassword is too common'],
      });
    }
    this.passwordResets.push(reset);
    this.endSession();
    this.cookie = null;
    return new Response(null, { status: 204 });
  }

  private newAccessToken(): Response {
    const accessToken = `access-${++this.count}`;
    this.accessTokens.add(accessToken);
    const mustChangePassword = this.temporaryPassword;
    if (mustChangePassword) {
      this.limitedTokens.add(accessToken);
    }
    return answer(200, { accessToken, mustChangePassword });
  }
}

function isAuth(path: string): boolean {
  return path.startsWith('/api/auth/');
}

function pause(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 2));
}

function answer(status: number, body: object): Response {
  return Response.json({ statusCode: status, ...body }, { status });
}

function fakeBroadcastChannel() {
  const channels = new Set<FakeChannel>();

  class FakeChannel extends EventTarget {
    constructor(private readonly name: string) {
      super();
      channels.add(this);
    }

    postMessage(data: unknown): void {
      for (const channel of channels) {
        if (channel !== this && channel.name === this.name) {
          setTimeout(() =>
            channel.dispatchEvent(new MessageEvent('message', { data })),
          );
        }
      }
    }
  }
  return FakeChannel;
}

function fakeLocks() {
  let last: Promise<unknown> = Promise.resolve();
  return {
    request<T>(_name: string, action: () => Promise<T>): Promise<T> {
      const result = last.then(action);
      last = result.catch(() => {}).then(pause);
      return result;
    },
  };
}
