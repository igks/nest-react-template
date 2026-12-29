import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeBrowser } from '../../test-support/fake-browser';
import { openPage } from '../../test-support/open-page';

const REGISTER = '/api/auth/register';
const PATH = '/complete-registration';
const PASSWORD = 'kvmwqzrtbnxy';
const EMAIL = 'ann+todos@example.test';
const UNREACHABLE = 'The server cannot be reached. Try again later.';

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

type Page = Awaited<ReturnType<typeof openPage>>;

const linkHash = (token = 'token-1', email = EMAIL) =>
  `#${new URLSearchParams({ token, email })}`;

async function openLink(token?: string, email?: string) {
  const opened = await openPage(PATH, null, linkHash(token, email));
  await opened.heading('Create your account');
  return opened;
}

async function choose({ page, user, press }: Page, password = PASSWORD) {
  const field = page.getByLabelText('Password');
  await user.clear(field);
  await user.type(field, password);
  await press('Create account');
}

const startPage = ({ page }: Page) => page.findByText('No todos yet.');

describe('completing a registration', () => {
  it('takes the token and the email out of the address and the history', async () => {
    const { router, location } = await openLink();
    expect(location()).toMatchObject({ pathname: PATH, hash: '' });
    await act(() => router.navigate(-1));
    expect(location().pathname).toBe('/before');
    await act(() => router.navigate(1));
    expect(location()).toMatchObject({ pathname: PATH, hash: '' });
  });

  it('names the email, which cannot be changed', async () => {
    const { page } = await openLink();
    expect(
      page.getByText(`Create the account for ${EMAIL}.`),
    ).toBeInTheDocument();
    const field = page.getByLabelText('Email');
    expect(field).toHaveValue(EMAIL);
    expect(field).toHaveAttribute('readonly');
    expect(field).toHaveAttribute('autocomplete', 'username');
  });

  it('sends nothing until the user submits', async () => {
    await openLink();
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(browser.countRequests(REGISTER)).toBe(0);
  });

  it('creates the account and shows the start page', async () => {
    const opened = await openLink();
    await choose(opened);
    expect(await startPage(opened)).toBeInTheDocument();
    expect(browser.registrations).toEqual([
      { email: EMAIL, password: PASSWORD, token: 'token-1' },
    ]);
    await act(() => opened.router.navigate(-1));
    expect(opened.location().pathname).toBe('/before');
  });

  it('logs out the other tabs of somebody else', async () => {
    browser.logIn();
    const other = await openPage('/');
    await startPage(other);
    const opened = await openLink();
    await choose(opened);
    expect(await startPage(opened)).toBeInTheDocument();
    expect(await other.heading('Log in')).toBeInTheDocument();
  });

  it('sends nothing of another tab as the new user', async () => {
    browser.logIn();
    const other = await openPage('/');
    await startPage(other);
    const opened = await openLink();
    let finish = () => {};
    browser.registerAnswers = new Promise((resolve) => (finish = resolve));
    await choose(opened);
    await vi.waitFor(() => expect(browser.registrations).toHaveLength(1));

    browser.expireAccessTokens();
    const waiting = other.loadAnything().then(
      () => 'sent',
      () => 'refused',
    );
    await act(() => vi.advanceTimersByTimeAsync(50));
    finish();

    expect(await waiting).toBe('refused');
    expect(browser.countRequests('/api/example')).toBe(1);
    expect(await other.heading('Log in')).toBeInTheDocument();
  });

  it('checks the password before sending it', async () => {
    const opened = await openLink();
    await choose(opened, 'short');
    expect(
      await opened.page.findByText('Use 12 to 128 characters.'),
    ).toBeInTheDocument();
    expect(browser.countRequests(REGISTER)).toBe(0);
  });

  it('can be tried again after a refused password', async () => {
    const opened = await openLink();
    await choose(opened, '123456789012');
    expect(
      await opened.page.findByText('The password is too common'),
    ).toBeInTheDocument();
    expect(opened.page.getByLabelText('Password')).toHaveFocus();
    await choose(opened);
    expect(await startPage(opened)).toBeInTheDocument();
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
    expect(await startPage(opened)).toBeInTheDocument();
  });

  it('leads to a new link when this one no longer works', async () => {
    const opened = await openLink('used');
    await choose(opened);
    expect(await opened.page.findByRole('alert')).toHaveTextContent(
      'This link no longer works. Ask for a new one.',
    );
    expect(opened.page.queryByLabelText('Password')).toBeNull();
    await opened.user.click(
      opened.page.getByRole('link', { name: 'Ask for a new link' }),
    );
    expect(await opened.heading('Create an account')).toBeInTheDocument();
  });

  it('leads to the login when the email has an account by now', async () => {
    const opened = await openLink('token-1', 'taken@example.test');
    await choose(opened);
    expect(await opened.page.findByRole('alert')).toHaveTextContent(
      'This email already has an account',
    );
    await opened.user.click(opened.page.getByRole('link', { name: 'Log in' }));
    expect(await opened.heading('Log in')).toBeInTheDocument();
  });

  it('keeps the session when the link does not work', async () => {
    browser.logIn();
    const opened = await openLink('used');
    await choose(opened);
    await opened.page.findByRole('alert');
    await act(() => opened.router.navigate('/'));
    expect(await startPage(opened)).toBeInTheDocument();
  });

  it.each([
    '',
    '#token=token-1',
    `#email=${EMAIL}`,
    `#token=&email=${EMAIL}`,
    '#token=token-1&email=',
  ])('asks for a new link when the address ends with "%s"', async (hash) => {
    const { page, heading } = await openPage(PATH, null, hash);
    await heading('Create your account');
    expect(page.getByRole('alert')).toHaveTextContent(
      'This link is not complete. Open it from the mail again, or ask for a new one.',
    );
    expect(page.queryByLabelText('Password')).toBeNull();
    expect(
      page.getByRole('link', { name: 'Ask for a new link' }),
    ).toHaveAttribute('href', '/register');
  });

  it('takes a second link that is opened in the same tab', async () => {
    const opened = await openLink('used');
    await choose(opened);
    await opened.page.findByRole('alert');
    await act(() =>
      opened.router.navigate(PATH + linkHash('token-2', 'bob@example.test')),
    );
    await choose(opened);
    await startPage(opened);
    expect(browser.registrations).toMatchObject([
      { token: 'token-2', email: 'bob@example.test' },
    ]);
  });

  it('keeps the token out of browser storage', async () => {
    localStorage.clear();
    sessionStorage.clear();
    const opened = await openLink();
    await choose(opened);
    await startPage(opened);
    expect([localStorage.length, sessionStorage.length]).toEqual([0, 0]);
  });
});
