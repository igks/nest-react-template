import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { expect, test as base } from '@playwright/test';

const expectedRefusal = /^Failed to load resource: .* status of (401|415|429)/;
const passwordRoutes =
  /\/api\/auth\/(login|register|registration-link|forgot-password|reset-password)$/;

export const test = base.extend({
  browserErrors: [
    async ({ context }, use) => {
      const errors = [];
      context.on('console', (message) => {
        if (
          message.type() === 'error' &&
          !expectedRefusal.test(message.text())
        ) {
          errors.push(message.text());
        }
      });
      context.on('weberror', (error) => errors.push(String(error.error())));
      await use(errors);
      expect(errors, 'errors in the browser').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

export const startPage = (page) => page.getByRole('heading', { name: 'Todos' });

export function newAccount() {
  const id = randomUUID();
  return { email: `${id}@example.test`, password: `password ${id}` };
}

export async function submit(page, button, { email, password }) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await press(page, button);
}

export async function press(page, button) {
  for (;;) {
    const answer = page.waitForResponse((response) =>
      passwordRoutes.test(response.url()),
    );
    await page.getByRole('button', { name: button }).click();
    if ((await answer).status() !== 429) {
      return;
    }
    await sleep(6000);
  }
}

export function behindTheScenes(page, what) {
  const port = Number(new URL(page.url()).port) + 1;
  return page.request.get(`http://127.0.0.1:${port}/${what}`);
}

export async function linkMailedTo(page, email, pathname) {
  const link = new RegExp(`^https:\\S+${pathname}#token=\\S+$`, 'm');
  let found;
  await expect(async () => {
    const mails = await (await behindTheScenes(page, 'mails')).json();
    found = mails
      .filter(({ to }) => to.includes(email))
      .map(({ text }) => link.exec(text)?.[0])
      .find(Boolean);
    expect(found).toBeDefined();
  }).toPass({ timeout: 10_000 });
  return found;
}

export async function register(page) {
  const account = newAccount();
  await page.goto('/register');
  await page.getByLabel('Email').fill(account.email);
  await press(page, 'Send the link');
  const link = await linkMailedTo(
    page,
    account.email,
    '/complete-registration',
  );
  await page.goto(link);
  await expect(page).toHaveURL('/complete-registration');
  await page.getByLabel('Password').fill(account.password);
  await press(page, 'Create account');
  await expect(startPage(page)).toBeVisible();
  const secrets = new URLSearchParams(new URL(link).hash.slice(1));
  return { ...account, token: secrets.get('token') };
}
