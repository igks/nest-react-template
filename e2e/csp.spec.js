import { expect, test } from './test.js';

test('the browser blocks a script that is put into the page', async ({
  browserErrors,
  page,
}) => {
  await page.route('/login', async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    await route.fulfill({
      response,
      body: body.replace(
        '</body>',
        '<script>window.ran = true</script></body>',
      ),
    });
  });

  await page.goto('/login');

  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
  expect(await page.evaluate(() => window.ran)).toBeUndefined();
  expect(browserErrors.splice(0)).toEqual([
    expect.stringContaining('Content Security Policy'),
  ]);
});

test('scripts cannot write HTML into the page', async ({
  browserErrors,
  page,
}) => {
  await page.goto('/login');
  const write = () => {
    document.body.innerHTML = '<p>written</p>';
  };
  await expect(page.evaluate(write)).rejects.toThrow('TrustedHTML');
  browserErrors.length = 0;
});
