import { readFile } from 'node:fs/promises';
import { behindTheScenes, expect, register, test } from './test.js';

test('upload a photo, download it and delete it', async ({ page, browser }) => {
  await register(page);
  await page.getByRole('link', { name: 'Files' }).click();
  await expect(page.getByText('No files yet.')).toBeVisible();

  await page.getByLabel('New file').setInputFiles({
    name: 'photo.png',
    mimeType: 'image/png',
    buffer: Buffer.from('<script>alert(1)</script>'),
  });
  await page.getByRole('button', { name: 'Upload' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Only JPEG, PNG, WebP and PDF files are allowed',
  );

  const name = 'café & 1.png';
  const buffer = await photo(page);
  await page
    .getByLabel('New file')
    .setInputFiles({ name, mimeType: 'image/png', buffer });
  await page.getByRole('button', { name: 'Upload' }).click();
  await expect(page.getByRole('listitem')).toContainText(name);

  await page.reload();
  await expect(page.getByRole('listitem')).toContainText(name);
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: `Download ${name}` }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe(name);
  expect(await readFile(await download.path())).toEqual(buffer);

  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  const other = await context.newPage();
  await register(other);
  await other.goto('/files');
  await expect(other.getByText('No files yet.')).toBeVisible();
  await context.close();

  await page.getByRole('button', { name: `Delete ${name}` }).click();
  await page.getByRole('button', { name: `Yes, delete ${name}` }).click();
  await expect(page.getByText('No files yet.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('No files yet.')).toBeVisible();

  const text = await (await behindTheScenes(page, 'logs')).text();
  expect(text).toContain('/api/files');
  expect(text).not.toMatch(/caf(é|%C3%A9|\\u00e9)/i);
});

async function photo(page) {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 50;
    canvas.getContext('2d').fillRect(10, 10, 20, 20);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  return Buffer.from(base64, 'base64');
}
