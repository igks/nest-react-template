import { vi } from 'vitest';

export class FakeBrowser {
  cookie: string | null = null;
  online = true;
  reused = false;
  acceptAccessTokens = true;
  readonly requests: string[] = [];
  private current: string | null = null;
  private count = 0;
  private readonly accessTokens = new Set<string>();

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
    if (path.startsWith('/api/auth/') && headers.get('X-CSRF') !== '1') {
      return answer(403, { message: 'Request from another site' });
    }
    const response = this.respond(path, headers, sentCookie, init.body);
    await pause();
    return response;
  };

  private respond(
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
        if (String(body).includes('123456789012')) {
          return answer(400, {
            message: 'Validation failed',
            details: ['password is too common'],
          });
        }
        this.logIn();
        return this.newAccessToken();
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
    return answer(200, { items: [], nextCursor: null });
  }

  private newAccessToken(): Response {
    const accessToken = `access-${++this.count}`;
    this.accessTokens.add(accessToken);
    return answer(200, { accessToken });
  }
}

function pause(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 2));
}

function answer(status: number, body: object): Response {
  return Response.json({ statusCode: status, ...body }, { status });
}

function fakeLocks() {
  let last: Promise<unknown> = Promise.resolve();
  return {
    request<T>(_name: string, action: () => Promise<T>): Promise<T> {
      const result = last.then(action);
      last = result.catch(() => {});
      return result;
    },
  };
}
