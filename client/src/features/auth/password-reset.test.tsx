import { act, render, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeBrowser } from '../../test-support/fake-browser';

const FORGOT_PASSWORD = '/api/auth/forgot-password';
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

async function openPage(path: string, state?: unknown) {
  vi.resetModules();
  const { routes } = await import('../../app/routes');
  const { restoreSession } = await import('../../lib/session');
  const router = createMemoryRouter(routes, {
    initialEntries: [{ pathname: path, state }],
  });
  restoreSession();
  const { container } = render(<RouterProvider router={router} />);
  const page = within(container);
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  return {
    page,
    user,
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
