import { randomUUID } from 'node:crypto';
import { expect, test as base } from '@playwright/test';

const loginRequired = /^Failed to load resource: .* status of 401/;

export const test = base.extend({
  browserErrors: [
    async ({ context }, use) => {
      const errors = [];
      context.on('console', (message) => {
        if (message.type() === 'error' && !loginRequired.test(message.text())) {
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
  await page.getByRole('button', { name: button }).click();
}

export async function register(page) {
  const account = newAccount();
  await page.goto('/register');
  await submit(page, 'Create account', account);
  await expect(startPage(page)).toBeVisible();
  return account;
}
