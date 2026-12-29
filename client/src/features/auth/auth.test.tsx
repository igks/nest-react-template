import { render, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeBrowser } from '../../test-support/fake-browser';

const REFRESH = '/api/auth/refresh';
const ANY_ROUTE = '/api/example';
const START_PAGE = { heading: 'Todos', text: 'No todos yet.' };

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
  const { restoreSession, send } = await import('../../lib/session');
  const { getAccessToken } = await import('../../lib/access-token');
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  restoreSession();
  const { container } = render(<RouterProvider router={router} />);
  const page = within(container);
  return {
    page,
    getAccessToken,
    loadAnything: () => send('/example'),
    path: () => router.state.location.pathname,
    heading: (name: string) => page.findByRole('heading', { name }),
    startPageLoaded: () => page.findByText(START_PAGE.text),
  };
}

type Tab = Awaited<ReturnType<typeof openTab>>;

async function fillIn(tab: Tab, button: string, password = 'kvmwqzrtbnxy') {
  const user = userEvent.setup();
  await user.type(await tab.page.findByLabelText('Email'), 'ann@example.test');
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
      expect(await tab.startPageLoaded()).toBeInTheDocument();
      expect(tab.path()).toBe('/');
    }
  });

  it('lets a refresh finish when another reload interrupts it', async () => {
    browser.logIn();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const tab = await openTab();
    await tab.startPageLoaded();
    expect(fetchSpy).toHaveBeenCalledWith(
      REFRESH,
      expect.objectContaining({ keepalive: true }),
    );
  });

  it('asks for a login when logged out, before loading anything else', async () => {
    const tab = await openTab();
    expect(await tab.heading('Log in')).toBeInTheDocument();
    expect(tab.path()).toBe('/login');
    expect(browser.requests).toEqual([REFRESH]);
  });

  it.each(['/login', '/register', '/forgot-password'])(
    'skips %s when logged in',
    async (path) => {
      browser.logIn();
      const tab = await openTab(path);
      expect(await tab.heading(START_PAGE.heading)).toBeInTheDocument();
      expect(tab.path()).toBe('/');
    },
  );

  it('can be tried again when the server cannot be reached', async () => {
    browser.logIn();
    browser.online = false;
    const tab = await openTab();
    expect(await tab.page.findByRole('alert')).toHaveTextContent(
      'The server cannot be reached.',
    );
    browser.online = true;
    await userEvent.click(tab.page.getByRole('button', { name: 'Try again' }));
    expect(await tab.startPageLoaded()).toBeInTheDocument();
  });
});

describe('login and registration', () => {
  it('shows the start page after a login', async () => {
    const tab = await openTab();
    await tab.heading('Log in');
    await fillIn(tab, 'Log in');
    expect(await tab.startPageLoaded()).toBeInTheDocument();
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
    expect(await tab.startPageLoaded()).toBeInTheDocument();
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
    const email = await tab.page.findByLabelText('Email');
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
    expect(await tab.startPageLoaded()).toBeInTheDocument();
    expect(browser.countRequests('/api/auth/login')).toBe(1);
  });

  it('sends one request for a double click', async () => {
    const tab = await openTab();
    await tab.heading('Log in');
    const user = userEvent.setup();
    await user.type(tab.page.getByLabelText('Email'), 'ann@example.test');
    await user.type(tab.page.getByLabelText('Password'), 'kvmwqzrtbnxy');
    await user.dblClick(tab.page.getByRole('button', { name: 'Log in' }));
    await tab.startPageLoaded();
    expect(browser.countRequests('/api/auth/login')).toBe(1);
  });

  it('keeps every token out of browser storage', async () => {
    const tab = await openTab();
    await tab.heading('Log in');
    await fillIn(tab, 'Log in');
    await tab.startPageLoaded();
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
    await tab.startPageLoaded();
    browser.expireAccessTokens();
    browser.requests.length = 0;

    await Promise.all([
      tab.loadAnything(),
      tab.loadAnything(),
      tab.loadAnything(),
    ]);

    expect(browser.countRequests(REFRESH)).toBe(1);
    expect(browser.countRequests(ANY_ROUTE)).toBe(6);
  });

  it('leads to one retry only, also when that is refused', async () => {
    browser.logIn();
    const tab = await openTab();
    await tab.startPageLoaded();
    browser.acceptAccessTokens = false;
    browser.requests.length = 0;

    await expect(tab.loadAnything()).rejects.toMatchObject({ status: 401 });

    expect(browser.requests).toEqual([ANY_ROUTE, REFRESH, ANY_ROUTE]);
  });

  it('leads to the login page when the session is over', async () => {
    browser.logIn();
    const tab = await openTab();
    await tab.startPageLoaded();
    browser.endSession();

    await expect(tab.loadAnything()).rejects.toMatchObject({ status: 401 });

    expect(await tab.heading('Log in')).toBeInTheDocument();
    expect(tab.getAccessToken()).toBeNull();
  });
});

describe('several tabs', () => {
  it('refresh at once without reusing a token', async () => {
    browser.logIn();
    const tabs = [await openTab(), await openTab(), await openTab()];
    for (const tab of tabs) {
      expect(await tab.startPageLoaded()).toBeInTheDocument();
    }
    browser.expireAccessTokens();
    await Promise.all(tabs.map((tab) => tab.loadAnything()));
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
    await Promise.all(tabs.map((tab) => tab.startPageLoaded()));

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
      await first.startPageLoaded();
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
    await tab.startPageLoaded();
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
    await Promise.all(tabs.map((tab) => tab.startPageLoaded()));
    browser.endSession();

    await clickLogOut(tabs[0]);

    await Promise.all(tabs.map(expectLoggedOut));
  });

  it('says so and stays logged in when the server cannot be reached', async () => {
    browser.logIn();
    const tab = await openTab();
    await tab.startPageLoaded();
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

describe('changing the password', () => {
  const CHANGE = '/api/auth/change-password';
  const NEW_PASSWORD = 'kvmwqzrtbnxy';

  async function openPage() {
    browser.logIn();
    const tab = await openTab('/change-password');
    await tab.heading('Change your password');
    return tab;
  }

  const current = (tab: Tab) => tab.page.getByLabelText('Current password');
  const next = (tab: Tab) => tab.page.getByLabelText('New password');

  async function change(tab: Tab, from: string, to: string) {
    const user = userEvent.setup();
    if (from) await user.type(current(tab), from);
    if (to) await user.type(next(tab), to);
    await user.click(tab.page.getByRole('button', { name: 'Change password' }));
  }

  it('is reached from the start page, keeps you logged in and says what happened', async () => {
    browser.logIn();
    const tab = await openTab();
    await tab.startPageLoaded();
    const user = userEvent.setup();
    await user.click(tab.page.getByRole('link', { name: 'Change password' }));
    await tab.heading('Change your password');

    await change(tab, 'old password', NEW_PASSWORD);

    expect(await tab.page.findByRole('status')).toHaveTextContent(
      'Your password has been changed.',
    );
    expect(tab.page.queryByLabelText('New password')).not.toBeInTheDocument();
    expect(browser.countRequests(CHANGE)).toBe(1);
    await user.click(tab.page.getByRole('link', { name: /^Back to/ }));
    expect(await tab.startPageLoaded()).toBeInTheDocument();
  });

  it('has a button to log out', async () => {
    const tab = await openPage();
    await userEvent.click(tab.page.getByRole('button', { name: 'Log out' }));
    expect(await tab.heading('Log in')).toBeInTheDocument();
  });

  it('shows a wrong current password next to its field', async () => {
    const tab = await openPage();
    await change(tab, 'wrong password', NEW_PASSWORD);
    await waitFor(() => expect(current(tab)).toBeInvalid());
    expect(current(tab)).toHaveAccessibleDescription(
      'The current password is wrong',
    );
    expect(current(tab)).toHaveFocus();
    expect(next(tab)).toBeValid();
    expect(tab.page.getAllByRole('alert')).toHaveLength(1);
  });

  it('shows why a new password was refused next to its field', async () => {
    const tab = await openPage();
    await change(tab, 'old password', '123456789012');
    await waitFor(() => expect(next(tab)).toBeInvalid());
    expect(next(tab)).toHaveAccessibleDescription(
      /The new password is too common/,
    );
    expect(next(tab)).toHaveFocus();
    expect(current(tab)).toBeValid();
  });

  it('checks both fields before sending them', async () => {
    const tab = await openPage();
    await change(tab, '', 'too short');
    await waitFor(() => expect(current(tab)).toHaveFocus());
    expect(current(tab)).toHaveAccessibleDescription(
      'Enter your current password.',
    );
    expect(next(tab)).toHaveAccessibleDescription(/Use 12 to 128 characters\./);
    expect(browser.countRequests(CHANGE)).toBe(0);
  });

  it('says so when the server cannot be reached', async () => {
    const tab = await openPage();
    browser.online = false;
    await change(tab, 'old password', NEW_PASSWORD);
    expect(await tab.page.findByRole('alert')).toHaveTextContent(
      'The server cannot be reached. Try again later.',
    );
  });

  it('asks for a login first and then comes back', async () => {
    const tab = await openTab('/change-password');
    await tab.heading('Log in');
    expect(tab.path()).toBe('/login');
    await fillIn(tab, 'Log in');
    expect(await tab.heading('Change your password')).toBeInTheDocument();
  });

  it('refreshes first when the access token has expired', async () => {
    const tab = await openPage();
    browser.expireAccessTokens();
    browser.requests.length = 0;
    await change(tab, 'old password', NEW_PASSWORD);
    await tab.page.findByRole('status');
    expect(browser.requests).toEqual([CHANGE, REFRESH, CHANGE]);
  });

  it('waits for a refresh in another tab, which replaces the cookie', async () => {
    const tab = await openPage();
    let answer = () => {};
    browser.refreshAnswers = new Promise((resolve) => {
      answer = resolve;
    });
    await openTab();
    await waitFor(() => expect(browser.countRequests(REFRESH)).toBe(2));

    await change(tab, 'old password', NEW_PASSWORD);
    expect(browser.countRequests(CHANGE)).toBe(0);
    answer();

    await tab.page.findByRole('status');
    expect(browser.countRequests(CHANGE)).toBe(1);
  });
});

describe('a temporary password', () => {
  beforeEach(() => {
    browser.temporaryPassword = true;
  });

  async function expectForced(tab: Tab) {
    expect(await tab.heading('Change your password')).toBeInTheDocument();
    expect(tab.path()).toBe('/change-password');
    expect(
      tab.page.getByText(
        'Your password is temporary. Choose a new one to continue.',
      ),
    ).toBeInTheDocument();
    expect(
      tab.page.queryByRole('link', { name: /^Back to/ }),
    ).not.toBeInTheDocument();
    expect(
      browser.requests.filter((path) => !path.startsWith('/api/auth/')),
    ).toEqual([]);
  }

  it('has to be replaced after the login, and then the start page opens', async () => {
    const tab = await openTab();
    await tab.heading('Log in');
    await fillIn(tab, 'Log in');
    await expectForced(tab);

    const user = userEvent.setup();
    await user.type(
      tab.page.getByLabelText('Current password'),
      'temporary password',
    );
    await user.type(tab.page.getByLabelText('New password'), 'kvmwqzrtbnxy');
    await user.click(tab.page.getByRole('button', { name: 'Change password' }));

    expect(await tab.page.findByRole('status')).toHaveTextContent(
      'Your password has been changed.',
    );
    await user.click(tab.page.getByRole('link', { name: /^Back to/ }));
    expect(await tab.startPageLoaded()).toBeInTheDocument();
  });

  it.each(['/', '/login', '/change-password'])(
    'still has to be replaced after opening %s again',
    async (path) => {
      browser.logIn();
      await expectForced(await openTab(path));
    },
  );

  it('leaves the choice to log out', async () => {
    browser.logIn();
    const tab = await openTab();
    await expectForced(tab);
    await userEvent.click(tab.page.getByRole('button', { name: 'Log out' }));
    expect(await tab.heading('Log in')).toBeInTheDocument();
  });
});
