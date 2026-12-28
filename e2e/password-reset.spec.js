import {
  behindTheScenes,
  expect,
  press,
  register,
  startPage,
  submit,
  test,
} from './test.js';

test('get a link by email, choose a new password and log in', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const { email, password } = await register(page);
  await page.getByRole('button', { name: 'Log out' }).click();

  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  await expect(
    page.getByRole('heading', { name: 'Forgot your password?' }),
  ).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await press(page, 'Send the link');
  await expect(page.getByText('a link is on its way')).toBeVisible();

  const link = await linkMailedTo(page, email);
  const token = link.split('#token=')[1];
  await page.goto(link);
  await expect(page).toHaveURL('/reset-password');
  const newPassword = `new ${password}`;
  await page.getByLabel('New password').fill(newPassword);
  await press(page, 'Save the new password');
  await expect(page.getByText('Your new password is saved')).toBeVisible();

  await page.getByRole('link', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
  await submit(page, 'Log in', { email, password: newPassword });
  await expect(startPage(page)).toBeVisible();

  const logs = await (await behindTheScenes(page, 'logs')).text();
  expect(logs).toContain('POST /api/auth/reset-password');
  expect(logs).toContain('"event":"password reset"');
  expect(logs).not.toContain(token);
  expect(logs).not.toContain(email);
});

async function linkMailedTo(page, email) {
  let mail;
  await expect(async () => {
    const mails = await (await behindTheScenes(page, 'mails')).json();
    mail = mails.find(({ to }) => to.includes(email));
    expect(mail).toBeDefined();
  }).toPass({ timeout: 10_000 });
  return /^https:\S+#token=\S+$/m.exec(mail.text)[0];
}
