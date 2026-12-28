import { expect, register, submit, test } from './test.js';

test('register, reload, log out and log in again', async ({ page }) => {
  const account = await register(page);
  await expect(page.getByText('No todos yet.')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Todos' })).toBeVisible();

  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
  await page.goto('/');
  await expect(page).toHaveURL('/login');

  await submit(page, 'Log in', { ...account, password: 'a wrong password' });
  await expect(page.getByText('Wrong email or password')).toBeVisible();
  await submit(page, 'Log in', account);
  await expect(page.getByRole('heading', { name: 'Todos' })).toBeVisible();
});

test('the session is in a cookie that scripts cannot read', async ({
  context,
  page,
}) => {
  await register(page);

  const cookies = await context.cookies(new URL('/api/auth', page.url()).href);
  expect(cookies).toEqual([
    expect.objectContaining({
      name: '__Secure-refresh',
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
      path: '/api/auth',
    }),
  ]);
  const readable = await page.evaluate(() => [
    document.cookie,
    localStorage.length,
    sessionStorage.length,
  ]);
  expect(readable).toEqual(['', 0, 0]);
});
