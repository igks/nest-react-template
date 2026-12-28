import { render, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeBrowser } from '../../test-support/fake-browser';

const REFRESH = '/api/auth/refresh';

let browser: FakeBrowser;

beforeEach(() => {
  browser = new FakeBrowser();
  browser.install();
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function openTab(path = '/') {
  vi.resetModules();
  const { routes } = await import('../../app/routes');
  const { restoreSession } = await import('../../lib/session');
  const { getAccessToken } = await import('../../lib/access-token');
  const { listTodos } = await import('../todos/api');
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  restoreSession();
  const { container } = render(<RouterProvider router={router} />);
  const page = within(container);
  return {
    page,
    getAccessToken,
    listTodos,
    path: () => router.state.location.pathname,
    heading: (name: string) => page.findByRole('heading', { name }),
    todosLoaded: () => page.findByText('No todos yet.'),
  };
}

type Tab = Awaited<ReturnType<typeof openTab>>;

async function fillIn(tab: Tab, button: string, password = 'kvmwqzrtbnxy') {
  const user = userEvent.setup();
  await user.type(tab.page.getByLabelText('Email'), 'ann@example.test');
  await user.type(tab.page.getByLabelText('Password'), password);
  await user.click(tab.page.getByRole('button', { name: button }));
}

describe('opening the app', () => {
  it('stays logged in after a reload, without showing the login page', async () => {
    browser.logIn();
    for (let load = 0; load < 2; load++) {
      const tab = await openTab();
      expect(tab.page.getByText('Loading…')).toBeInTheDocument();
      expect(tab.page.queryByLabelText('Password')).not.toBeInTheDocument();
      expect(await tab.todosLoaded()).toBeInTheDocument();
      expect(tab.path()).toBe('/');
    }
  });

  it('lets a refresh finish when another reload interrupts it', async () => {
    browser.logIn();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const tab = await openTab();
    await tab.todosLoaded();
    expect(fetchSpy).toHaveBeenCalledWith(
      REFRESH,
      expect.objectContaining({ keepalive: true }),
    );
  });

  it('asks for a login when logged out, before loading any todos', async () => {
    const tab = await openTab();
    expect(await tab.heading('Log in')).toBeInTheDocument();
    expect(tab.path()).toBe('/login');
    expect(browser.requests).toEqual([REFRESH]);
  });

  it.each(['/login', '/register'])('skips %s when logged in', async (path) => {
    browser.logIn();
    const tab = await openTab(path);
    expect(await tab.heading('Todos')).toBeInTheDocument();
    expect(tab.path()).toBe('/');
  });

  it('can be tried again when the server cannot be reached', async () => {
    browser.logIn();
    browser.online = false;
    const tab = await openTab();
    expect(await tab.page.findByRole('alert')).toHaveTextContent(
      'The server cannot be reached.',
    );
    browser.online = true;
    await userEvent.click(tab.page.getByRole('button', { name: 'Try again' }));
    expect(await tab.todosLoaded()).toBeInTheDocument();
  });
});

describe('login and registration', () => {
  it('shows the todos after a login', async () => {
    const tab = await openTab();
    await tab.heading('Log in');
    await fillIn(tab, 'Log in');
    expect(await tab.todosLoaded()).toBeInTheDocument();
  });

  it('shows why a login was refused and keeps what was typed', async () => {
    const tab = await openTab();
    await tab.heading('Log in');
    await fillIn(tab, 'Log in', 'wrong password');
    expect(await tab.page.findByRole('alert')).toHaveTextContent(
      'Wrong email or password',
    );
    expect(tab.page.getByLabelText('Password')).toHaveValue('wrong password');
    expect(tab.page.getByRole('button', { name: 'Log in' })).toBeEnabled();
    expect(browser.countRequests(REFRESH)).toBe(1);
  });

  it('says so when the server cannot be reached', async () => {
    const tab = await openTab();
    await tab.heading('Log in');
    browser.online = false;
    await fillIn(tab, 'Log in');
    expect(await tab.page.findByRole('alert')).toHaveTextContent(
      'The server cannot be reached. Try again later.',
    );
  });

  it('logs in after creating an account', async () => {
    const tab = await openTab();
    await tab.heading('Log in');
    await userEvent.click(
      tab.page.getByRole('link', { name: 'Create an account' }),
    );
    await tab.heading('Create an account');
    await fillIn(tab, 'Create account');
    expect(await tab.todosLoaded()).toBeInTheDocument();
  });

  it('shows what is wrong with a refused password', async () => {
    const tab = await openTab('/register');
    await tab.heading('Create an account');
    await fillIn(tab, 'Create account', '123456789012');
    expect(await tab.page.findByRole('alert')).toHaveTextContent(
      'The password is too common',
    );
  });

  it('keeps every token out of browser storage', async () => {
    const tab = await openTab();
    await tab.heading('Log in');
    await fillIn(tab, 'Log in');
    await tab.todosLoaded();
    expect(tab.getAccessToken()).toMatch(/^access-/);
    expect(localStorage).toHaveLength(0);
    expect(sessionStorage).toHaveLength(0);
    expect(document.cookie).toBe('');
    expect(window.name).toBe('');
  });
});

describe('an expired access token', () => {
  it('is replaced once for several requests', async () => {
    browser.logIn();
    const tab = await openTab();
    await tab.todosLoaded();
    browser.expireAccessTokens();
    browser.requests.length = 0;

    await Promise.all([tab.listTodos(), tab.listTodos(), tab.listTodos()]);

    expect(browser.countRequests(REFRESH)).toBe(1);
    expect(browser.countRequests('/api/todos')).toBe(6);
  });

  it('leads to one retry only, also when that is refused', async () => {
    browser.logIn();
    const tab = await openTab();
    await tab.todosLoaded();
    browser.acceptAccessTokens = false;
    browser.requests.length = 0;

    await expect(tab.listTodos()).rejects.toMatchObject({ status: 401 });

    expect(browser.requests).toEqual(['/api/todos', REFRESH, '/api/todos']);
  });

  it('leads to the login page when the session is over', async () => {
    browser.logIn();
    const tab = await openTab();
    await tab.todosLoaded();
    browser.endSession();

    await expect(tab.listTodos()).rejects.toMatchObject({ status: 401 });

    expect(await tab.heading('Log in')).toBeInTheDocument();
    expect(tab.getAccessToken()).toBeNull();
  });
});

describe('several tabs', () => {
  it('refresh at once without reusing a token', async () => {
    browser.logIn();
    const tabs = [await openTab(), await openTab(), await openTab()];
    for (const tab of tabs) {
      expect(await tab.todosLoaded()).toBeInTheDocument();
    }
    browser.expireAccessTokens();
    await Promise.all(tabs.map((tab) => tab.listTodos()));
    expect(browser.reused).toBe(false);
    expect(browser.countRequests(REFRESH)).toBe(6);
  });
});
