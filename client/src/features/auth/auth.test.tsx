import { render, waitFor, within } from '@testing-library/react';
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

  it('shows a server error next to its field and focuses it', async () => {
    const tab = await openTab('/register');
    await tab.heading('Create an account');
    await fillIn(tab, 'Create account', '123456789012');
    const password = tab.page.getByLabelText('Password');
    await waitFor(() => expect(password).toBeInvalid());
    expect(password).toHaveAccessibleDescription(/The password is too common/);
    expect(password).toHaveAccessibleDescription(/12 to 128 characters/);
    expect(password).toHaveFocus();
    expect(tab.page.getByLabelText('Email')).toBeValid();
  });

  it('shows a server error without a field above the button', async () => {
    const tab = await openTab();
    await tab.heading('Log in');
    await fillIn(tab, 'Log in', 'wrong password');
    const alert = await tab.page.findByRole('alert');
    const button = tab.page.getByRole('button', { name: 'Log in' });
    expect(
      alert.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(tab.page.getByLabelText('Email')).toBeValid();
    expect(tab.page.getByLabelText('Password')).toBeValid();
  });

  it('checks a new account before sending it, starting at the first field', async () => {
    const tab = await openTab('/register');
    await tab.heading('Create an account');
    const email = tab.page.getByLabelText('Email');
    const password = tab.page.getByLabelText('Password');
    const user = userEvent.setup();
    await user.type(email, 'ann');
    await user.type(password, 'too short');
    await user.click(tab.page.getByRole('button', { name: 'Create account' }));

    await waitFor(() => expect(email).toHaveFocus());
    expect(email).toBeInvalid();
    expect(email).toHaveAccessibleDescription('Enter a valid email address.');
    expect(password).toBeInvalid();
    expect(password).toHaveAccessibleDescription(/Use 12 to 128 characters\./);
    expect(browser.countRequests('/api/auth/register')).toBe(0);

    await user.type(email, '@example.test');
    await waitFor(() => expect(email).toBeValid());
  });

  it('counts an emoji in a new password as one character', async () => {
    const tab = await openTab('/register');
    await tab.heading('Create an account');
    await fillIn(tab, 'Create account', '🦊'.repeat(11));
    const password = tab.page.getByLabelText('Password');
    await waitFor(() => expect(password).toBeInvalid());
    expect(browser.countRequests('/api/auth/register')).toBe(0);
  });

  it('requires an email and a password to log in', async () => {
    const tab = await openTab();
    await tab.heading('Log in');
    await userEvent.click(tab.page.getByRole('button', { name: 'Log in' }));
    const email = tab.page.getByLabelText('Email');
    await waitFor(() => expect(email).toHaveFocus());
    expect(email).toHaveAccessibleDescription('Enter your email.');
    expect(tab.page.getByLabelText('Password')).toHaveAccessibleDescription(
      'Enter your password.',
    );
    expect(browser.countRequests('/api/auth/login')).toBe(0);
  });

  it('sends a short password on login', async () => {
    const tab = await openTab();
    await tab.heading('Log in');
    await fillIn(tab, 'Log in', 'short');
    expect(await tab.todosLoaded()).toBeInTheDocument();
    expect(browser.countRequests('/api/auth/login')).toBe(1);
  });

  it('sends one request for a double click', async () => {
    const tab = await openTab();
    await tab.heading('Log in');
    const user = userEvent.setup();
    await user.type(tab.page.getByLabelText('Email'), 'ann@example.test');
    await user.type(tab.page.getByLabelText('Password'), 'kvmwqzrtbnxy');
    await user.dblClick(tab.page.getByRole('button', { name: 'Log in' }));
    await tab.todosLoaded();
    expect(browser.countRequests('/api/auth/login')).toBe(1);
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

describe('logging out', () => {
  const LOGOUT = '/api/auth/logout';

  const clickLogOut = (tab: Tab) =>
    userEvent.click(tab.page.getByRole('button', { name: 'Log out' }));

  async function expectLoggedOut(tab: Tab) {
    expect(await tab.heading('Log in')).toBeInTheDocument();
    expect(tab.path()).toBe('/login');
    expect(tab.getAccessToken()).toBeNull();
  }

  it('shows the login page in every tab, also after a reload', async () => {
    browser.logIn();
    const tabs = [await openTab(), await openTab()] as const;
    await Promise.all(tabs.map((tab) => tab.todosLoaded()));

    await clickLogOut(tabs[0]);

    await Promise.all(tabs.map(expectLoggedOut));
    expect(browser.countRequests(LOGOUT)).toBe(1);
    await expectLoggedOut(await openTab());
  });

  it.each(['with', 'without'])(
    'wins from a refresh that is under way in another tab, %s browser locks',
    async (locks) => {
      if (locks === 'without') {
        Reflect.deleteProperty(navigator, 'locks');
      }
      browser.logIn();
      const first = await openTab();
      await first.todosLoaded();
      let answer = () => {};
      browser.refreshAnswers = new Promise((resolve) => {
        answer = resolve;
      });
      const second = await openTab();
      await waitFor(() => expect(browser.countRequests(REFRESH)).toBe(2));

      await clickLogOut(first);
      if (locks === 'without') {
        await expectLoggedOut(second);
      }
      answer();

      await expectLoggedOut(first);
      await expectLoggedOut(second);
      await new Promise((resolve) => setTimeout(resolve, 20));
      await expectLoggedOut(second);
    },
  );

  it('refreshes first when the access token has expired', async () => {
    browser.logIn();
    const tab = await openTab();
    await tab.todosLoaded();
    browser.expireAccessTokens();
    browser.requests.length = 0;

    await clickLogOut(tab);

    await expectLoggedOut(tab);
    expect(browser.requests).toEqual([LOGOUT, REFRESH, LOGOUT]);
    expect(browser.cookie).toBeNull();
  });

  it('also works when the session is already over', async () => {
    browser.logIn();
    const tabs = [await openTab(), await openTab()] as const;
    await Promise.all(tabs.map((tab) => tab.todosLoaded()));
    browser.endSession();

    await clickLogOut(tabs[0]);

    await Promise.all(tabs.map(expectLoggedOut));
  });

  it('says so and stays logged in when the server cannot be reached', async () => {
    browser.logIn();
    const tab = await openTab();
    await tab.todosLoaded();
    browser.online = false;

    await clickLogOut(tab);

    expect(await tab.page.findByRole('alert')).toHaveTextContent(
      'Could not log out. Try again.',
    );
    expect(tab.path()).toBe('/');
    browser.online = true;
    await clickLogOut(tab);
    await expectLoggedOut(tab);
  });
});
