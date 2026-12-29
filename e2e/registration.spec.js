import {
  behindTheScenes,
  expect,
  newAccount,
  register,
  startPage,
  submit,
  test,
} from './test.js';

test('register with a link by email, log out and log in', async ({ page }) => {
  const { email, password, token } = await register(page);

  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
  await submit(page, 'Log in', { email, password });
  await expect(startPage(page)).toBeVisible();

  const logs = await (await behindTheScenes(page, 'logs')).text();
  expect(logs).toContain('POST /api/auth/registration-link');
  expect(logs).toContain('"event":"registered"');
  expect(token).toMatch(/^[\w-]{43}$/);
  expect(logs).not.toContain(token);
  expect(logs).not.toContain(email.split('@')[0]);
});

test('there is no account without a link', async ({ baseURL, page }) => {
  const { email, password } = newAccount();
  const headers = { Origin: baseURL, 'X-CSRF': '1' };
  let answer;
  await expect(async () => {
    answer = await page.request.post('/api/auth/register', {
      headers,
      data: { email, password },
    });
    expect(answer.status()).not.toBe(429);
  }).toPass({ intervals: [6000], timeout: 80_000 });

  expect(answer.status()).toBe(400);
  expect((await answer.json()).message).toBe(
    'This link no longer works. Ask for a new one.',
  );
});
