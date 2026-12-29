import { act, render, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeBrowser } from '../../test-support/fake-browser';

const FORGOT_PASSWORD = '/api/auth/forgot-password';
const RESET_PASSWORD = '/api/auth/reset-password';
const NEW_PASSWORD = 'kvmwqzrtbnxy';
const EMAIL = 'ann@example.test';
const SENT =
  'If this email has an account, a link is on its way. It works for 10 minutes. Check your spam folder too.';
const UNREACHABLE = 'The server cannot be reached. Try again later.';
const LIMITED = 'Too many requests for a link. Try again in 60 min';

let browser: FakeBrowser;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  browser = new FakeBrowser();
  browser.install();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function openPage(pathname: string, state?: unknown, hash = '') {
  vi.resetModules();
  const { routes } = await import('../../app/routes');
  const { restoreSession } = await import('../../lib/session');
  const router = createMemoryRouter(routes, {
    initialEntries: ['/before', { pathname, state, hash }],
    initialIndex: 1,
  });
  restoreSession();
  const { container } = render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
  const page = within(container);
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  return {
    page,
    user,
    router,
    location: () => router.state.location,
    heading: (name: string) => page.findByRole('heading', { name }),
    press: (name: string) => user.click(page.getByRole('button', { name })),
  };
}

type Page = Awaited<ReturnType<typeof openPage>>;

async function openForm() {
  const opened = await openPage('/forgot-password');
  await opened.heading('Forgot your password?');
  return opened;
}

async function askForLink({ page, user, press }: Page, email = EMAIL) {
  await user.type(page.getByLabelText('Email'), email);
  await press('Send the link');
}

async function openSentPage() {
  const opened = await openForm();
  await askForLink(opened);
  await opened.page.findByText(SENT);
  return opened;
}

const sendAgain = ({ page }: Page) =>
  page.getByRole('button', { name: 'Send again' });

const wait = (seconds: number) =>
  act(() => vi.advanceTimersByTimeAsync(seconds * 1000));

describe('asking for a reset link', () => {
  it('is reached from the login page, and leads back to it', async () => {
    const state = { from: '/change-password' };
    const { page, user, heading, location } = await openPage('/login', state);
    await heading('Log in');
    await user.click(page.getByRole('link', { name: 'Forgot your password?' }));
    await heading('Forgot your password?');
    expect(location()).toMatchObject({ pathname: '/forgot-password', state });
    await user.click(page.getByRole('link', { name: 'Back to the login' }));
    await heading('Log in');
    expect(location()).toMatchObject({ pathname: '/login', state });
  });

  it('sends the email and says the same for every email', async () => {
    const { page } = await openSentPage();
    expect(browser.resetLinkEmails).toEqual([EMAIL]);
    expect(page.getByText(SENT).closest('[role=status]')).not.toBeNull();
    expect(page.queryByLabelText('Email')).not.toBeInTheDocument();
  });

  it('refuses something that is no email address', async () => {
    const opened = await openForm();
    await askForLink(opened, 'ann');
    expect(
      await opened.page.findByText('Enter a valid email address.'),
    ).toBeInTheDocument();
    expect(opened.page.getByLabelText('Email')).toHaveFocus();
    expect(browser.countRequests(FORGOT_PASSWORD)).toBe(0);
  });

  it.each([
    [403, 'Password reset by email is turned off'],
    [429, LIMITED],
  ])('shows why the server refused with %i', async (status, message) => {
    browser.resetLinkRefusal = { status, message };
    const opened = await openForm();
    await askForLink(opened);
    expect(await opened.page.findByRole('alert')).toHaveTextContent(message);
    expect(opened.page.getByLabelText('Email')).toHaveValue(EMAIL);
    expect(opened.page.queryByText(SENT)).not.toBeInTheDocument();
  });

  it('says so when the server cannot be reached', async () => {
    const opened = await openForm();
    browser.online = false;
    await askForLink(opened);
    expect(await opened.page.findByRole('alert')).toHaveTextContent(
      UNREACHABLE,
    );
  });
});

describe('sending the link again', () => {
  it('is possible after 60 seconds, and shows how long that takes', async () => {
    const opened = await openSentPage();
    const { page, press } = opened;
    expect(page.getByText('60 s')).toBeInTheDocument();
    await wait(30);
    expect(page.getByText(/^(30|29) s$/)).toBeInTheDocument();
    await wait(25);
    expect(sendAgain(opened)).toHaveAttribute('aria-disabled', 'true');
    await press('Send again');
    expect(browser.resetLinkEmails).toHaveLength(1);

    await wait(5);
    expect(sendAgain(opened)).not.toHaveAttribute('aria-disabled', 'true');
    expect(page.queryByText(/\d s$/)).not.toBeInTheDocument();
  });

  it('tells a screen reader only when the button can be used', async () => {
    const { page } = await openSentPage();
    const ready = 'You can send it again now.';
    expect(page.getByText('60 s')).toHaveAttribute('aria-hidden', 'true');
    await wait(50);
    expect(page.queryByText(ready)).not.toBeInTheDocument();
    await wait(10);
    expect(page.getByText(ready)).toHaveAttribute('role', 'status');
  });

  it('sends the same email, waits again, and ends after three requests', async () => {
    const opened = await openSentPage();
    const { page, press } = opened;
    await wait(60);
    await press('Send again');
    expect(
      await page.findByText('If there is an account, another link is coming.'),
    ).toBeInTheDocument();
    expect(sendAgain(opened)).toHaveAttribute('aria-disabled', 'true');
    expect(sendAgain(opened)).toHaveFocus();

    await wait(60);
    await press('Send again');
    expect(
      await page.findByText(
        'No mail? Check your spam folder and the address, or try again in an hour.',
      ),
    ).toBeInTheDocument();
    expect(
      page.queryByRole('button', { name: 'Send again' }),
    ).not.toBeInTheDocument();
    expect(browser.resetLinkEmails).toEqual([EMAIL, EMAIL, EMAIL]);
  });

  it('sends one request for a double click', async () => {
    const opened = await openSentPage();
    await wait(60);
    await opened.user.dblClick(sendAgain(opened));
    await wait(1);
    expect(browser.resetLinkEmails).toHaveLength(2);
  });

  it('shows a refusal, and does not count that request', async () => {
    const opened = await openSentPage();
    const { page, press } = opened;
    await wait(60);
    browser.resetLinkRefusal = { status: 429, message: LIMITED };
    await press('Send again');
    expect(await page.findByRole('alert')).toHaveTextContent(LIMITED);

    browser.resetLinkRefusal = null;
    browser.online = false;
    await press('Send again');
    expect(await page.findByText(UNREACHABLE)).toBeInTheDocument();

    browser.online = true;
    await press('Send again');
    await page.findByText('If there is an account, another link is coming.');
    expect(page.queryByRole('alert')).not.toBeInTheDocument();
    expect(sendAgain(opened)).toBeInTheDocument();
    expect(browser.resetLinkEmails).toHaveLength(2);
  });

  it('can go to another email', async () => {
    const opened = await openSentPage();
    const { page, press, user } = opened;
    await press('Use another email');
    const field = page.getByLabelText('Email');
    expect(field).toHaveValue(EMAIL);
    await user.clear(field);
    await askForLink(opened, 'bob@example.test');
    await page.findByText(SENT);
    expect(browser.resetLinkEmails).toEqual([EMAIL, 'bob@example.test']);
  });
});

describe('choosing a new password', () => {
  const openLink = async (token = 'token-1') => {
    const opened = await openPage('/reset-password', null, `#token=${token}`);
    await opened.heading('Choose a new password');
    return opened;
  };

  async function choose({ page, user, press }: Page, password = NEW_PASSWORD) {
    const field = page.getByLabelText('New password');
    await user.clear(field);
    await user.type(field, password);
    await press('Save the new password');
  }

  const saved = ({ page }: Page) =>
    page.findByText(
      'Your new password is saved. All your devices have to log in again.',
    );

  it('takes the token out of the address and the history', async () => {
    const { router, location } = await openLink();
    expect(location()).toMatchObject({ pathname: '/reset-password', hash: '' });
    await act(() => router.navigate(-1));
    expect(location().pathname).toBe('/before');
    await act(() => router.navigate(1));
    expect(location()).toMatchObject({ pathname: '/reset-password', hash: '' });
  });

  it('sends nothing until the user saves', async () => {
    await openLink();
    await wait(5);
    expect(browser.countRequests(RESET_PASSWORD)).toBe(0);
  });

  it('saves the password and leads to the login', async () => {
    const opened = await openLink();
    await choose(opened);
    expect(await saved(opened)).toBeInTheDocument();
    expect(browser.passwordResets).toEqual([
      { token: 'token-1', newPassword: NEW_PASSWORD },
    ]);
    expect(opened.page.queryByLabelText('New password')).toBeNull();
    await opened.user.click(opened.page.getByRole('link', { name: 'Log in' }));
    expect(await opened.heading('Log in')).toBeInTheDocument();
  });

  it('ends the session in this browser and in its other tabs', async () => {
    browser.logIn();
    const other = await openPage('/');
    await other.page.findByText('No todos yet.');
    const opened = await openLink();
    await choose(opened);
    await saved(opened);

    expect(await other.heading('Log in')).toBeInTheDocument();
    expect(browser.countRequests('/api/auth/logout')).toBe(0);
    await opened.user.click(opened.page.getByRole('link', { name: 'Log in' }));
    expect(await opened.heading('Log in')).toBeInTheDocument();
  });

  it('checks the password before sending it', async () => {
    const opened = await openLink();
    await choose(opened, 'short');
    expect(
      await opened.page.findByText('Use 12 to 128 characters.'),
    ).toBeInTheDocument();
    expect(browser.countRequests(RESET_PASSWORD)).toBe(0);
  });

  it('can be tried again after a refused password', async () => {
    const opened = await openLink();
    await choose(opened, '123456789012');
    expect(
      await opened.page.findByText('The new password is too common'),
    ).toBeInTheDocument();
    expect(opened.page.getByLabelText('New password')).toHaveFocus();
    await choose(opened);
    expect(await saved(opened)).toBeInTheDocument();
  });

  it('can be tried again when the server cannot be reached', async () => {
    const opened = await openLink();
    browser.online = false;
    await choose(opened);
    expect(await opened.page.findByRole('alert')).toHaveTextContent(
      UNREACHABLE,
    );
    browser.online = true;
    await choose(opened);
    expect(await saved(opened)).toBeInTheDocument();
  });

  it('leads to a new link when this one no longer works', async () => {
    const opened = await openLink('used');
    await choose(opened);
    expect(await opened.page.findByRole('alert')).toHaveTextContent(
      'This link no longer works. Ask for a new one.',
    );
    expect(opened.page.queryByLabelText('New password')).toBeNull();
    await opened.user.click(
      opened.page.getByRole('link', { name: 'Ask for a new link' }),
    );
    expect(await opened.heading('Forgot your password?')).toBeInTheDocument();
  });

  it('keeps the session when the link does not work', async () => {
    browser.logIn();
    const opened = await openLink('used');
    await choose(opened);
    await opened.page.findByRole('alert');
    await act(() => opened.router.navigate('/'));
    expect(await opened.heading('Todos')).toBeInTheDocument();
  });

  it.each(['', '#token=', '#other=1'])(
    'asks for a new link when the address ends with "%s"',
    async (hash) => {
      const { page, heading } = await openPage('/reset-password', null, hash);
      await heading('Choose a new password');
      expect(page.getByRole('alert')).toHaveTextContent(
        'This link is not complete. Open it from the mail again, or ask for a new one.',
      );
      expect(page.queryByLabelText('New password')).toBeNull();
    },
  );

  it('takes a second link that is opened in the same tab', async () => {
    const opened = await openLink('used');
    await choose(opened);
    await opened.page.findByRole('alert');
    await act(() => opened.router.navigate('/reset-password#token=token-2'));
    await choose(opened);
    await saved(opened);
    expect(browser.passwordResets).toMatchObject([{ token: 'token-2' }]);
    expect(opened.location().hash).toBe('');
  });

  it('keeps the token out of browser storage', async () => {
    localStorage.clear();
    sessionStorage.clear();
    const opened = await openLink();
    await choose(opened);
    await saved(opened);
    expect([localStorage.length, sessionStorage.length]).toEqual([0, 0]);
  });
});
