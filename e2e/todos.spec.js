import { expect, register, test } from './test.js';

test('add a todo, mark it done and delete it', async ({ page }) => {
  await register(page);
  const title = 'Buy <b>milk</b> & "bread"';

  await page.getByRole('textbox').fill(title);
  await page.getByRole('button', { name: 'Add' }).click();
  const todo = page.getByRole('checkbox', { name: title });
  await expect(todo).not.toBeChecked();
  await todo.click();
  await expect(todo).toBeChecked();

  await page.reload();
  await expect(todo).toBeChecked();

  await page.getByRole('button', { name: `Delete ${title}` }).click();
  await expect(page.getByText('No todos yet.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('No todos yet.')).toBeVisible();
});
