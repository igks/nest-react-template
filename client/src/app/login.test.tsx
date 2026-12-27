import { render, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeBrowser } from '../test-support/fake-browser';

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
  const { routes } = await import('./routes');
  const { restoreSession } = await import('../lib/session');
  const { getAccessToken } = await import('../lib/access-token');
  const { listTodos } = await import('../features/todos/api');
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
      expect(await tab.heading('Todos')).toBeInTheDocument();
    }
  });

  it('asks for a login and then shows the page that was opened', async () => {
    const tab = await openTab('/change-password');
    await tab.heading('Log in');
    expect(tab.path()).toBe('/login');
    await fillIn(tab, 'Log in');
    expect(await tab.heading('Change password')).toBeInTheDocument();
  });

  it('skips the login page when logged in', async () => {
    browser.logIn();
    const tab = await openTab('/login');
    expect(await tab.heading('Todos')).toBeInTheDocument();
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
    expect(await tab.heading('Todos')).toBeInTheDocument();
  });
});

describe('login and registration', () => {
  it('shows why a login was refused', async () => {
    const tab = await openTab();
    await tab.heading('Log in');
    await fillIn(tab, 'Log in', 'wrong password');
    expect(await tab.page.findByRole('alert')).toHaveTextContent(
      'Wrong email or password',
    );
    expect(tab.page.getByLabelText('Password')).toHaveValue('wrong password');
  });

  it('logs in after creating an account', async () => {
    const tab = await openTab();
    await tab.heading('Log in');
    await userEvent.click(
      tab.page.getByRole('link', { name: 'Create an account' }),
    );
    await tab.heading('Create an account');
    await fillIn(tab, 'Create account');
    expect(await tab.heading('Todos')).toBeInTheDocument();
  });

  it('keeps every token out of browser storage', async () => {
    const tab = await openTab();
    await tab.heading('Log in');
    await fillIn(tab, 'Log in');
    await tab.heading('Todos');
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

    const refreshes = browser.requests.filter((r) => r.endsWith('/refresh'));
    expect(refreshes).toHaveLength(1);
  });

  it('leads to the login page when the session is over', async () => {
    browser.logIn();
    const tab = await openTab();
    await tab.todosLoaded();
    browser.endSession();
    await expect(tab.listTodos()).rejects.toThrow();
    expect(await tab.heading('Log in')).toBeInTheDocument();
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
    expect(browser.cookie).not.toBeNull();
  });

  it('are all logged out together', async () => {
    browser.logIn();
    const [first, second] = [await openTab(), await openTab()];
    await first.todosLoaded();
    await second.todosLoaded();

    await userEvent.click(first.page.getByRole('button', { name: 'Log out' }));

    expect(await first.heading('Log in')).toBeInTheDocument();
    expect(await second.heading('Log in')).toBeInTheDocument();
    expect(second.getAccessToken()).toBeNull();
  });

  it('are all logged in together', async () => {
    const [first, second] = [await openTab(), await openTab()];
    await first.heading('Log in');
    await second.heading('Log in');
    await fillIn(first, 'Log in');
    expect(await second.heading('Todos')).toBeInTheDocument();
    expect(browser.reused).toBe(false);
  });
});

describe('logout', () => {
  it('says so when it failed, and stays logged in', async () => {
    browser.logIn();
    const tab = await openTab();
    await tab.todosLoaded();
    browser.online = false;
    await userEvent.click(tab.page.getByRole('button', { name: 'Log out' }));
    expect(await tab.page.findByText('Could not log out.')).toBeInTheDocument();
    expect(tab.path()).toBe('/');
  });
});

describe('change password', () => {
  async function change(current: string) {
    browser.logIn();
    const tab = await openTab('/change-password');
    await tab.heading('Change password');
    const user = userEvent.setup();
    await user.type(tab.page.getByLabelText('Current password'), current);
    await user.type(tab.page.getByLabelText('New password'), 'kvmwqzrtbnxy');
    await user.click(tab.page.getByRole('button', { name: 'Change password' }));
    return tab;
  }

  it('confirms the change and clears the fields', async () => {
    const tab = await change('some password');
    expect(await tab.page.findByRole('status')).toHaveTextContent(
      'Your password was changed. Other devices were logged out.',
    );
    await waitFor(() =>
      expect(tab.page.getByLabelText('New password')).toHaveValue(''),
    );
  });

  it('shows why the change was refused', async () => {
    const tab = await change('wrong password');
    expect(await tab.page.findByRole('alert')).toHaveTextContent(
      'The current password is wrong',
    );
  });
});
