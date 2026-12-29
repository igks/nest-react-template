import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FakeBrowser } from '@/test-support/fake-browser';
import { openPage } from '@/test-support/open-page';

let browser: FakeBrowser;
let uploads: unknown[];

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  browser = new FakeBrowser();
  browser.install();
  browser.logIn();
  uploads = [];
  const list = { items: [], nextCursor: null, usedBytes: 0, maxBytes: 1 };
  const stored = { id: 1, name: 'a.png', size: 1, type: 'image/png' };
  browser.answers.set('GET /api/files', () => Response.json(list));
  browser.answers.set('POST /api/files', (body) => {
    uploads.push(body);
    return Response.json({ ...stored, createdAt: '2026-01-01T10:00:00.000Z' });
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('is reached from the start page and leads back', async () => {
  const { page, user, heading, location } = await openPage('/');
  await user.click(await page.findByRole('link', { name: 'Files' }));
  await heading('Files');
  expect(location().pathname).toBe('/files');
  await user.click(page.getByRole('link', { name: 'Back to the start page' }));
  expect(location().pathname).toBe('/');
});

it('sends the upload again after an access token has expired', async () => {
  const { page, user, press } = await openPage('/files');
  await page.findByText('No files yet.');
  const file = new File(['x'], 'a.png');
  await user.upload(page.getByLabelText('New file'), file);
  browser.expireAccessTokens();

  await press('Upload');

  await page.findByText('a.png');
  expect(uploads).toHaveLength(1);
  expect((uploads[0] as FormData).get('file')).toEqual(file);
  expect(browser.countRequests('/api/files')).toBeGreaterThanOrEqual(3);
});

it('needs a login', async () => {
  browser.cookie = null;
  const { heading } = await openPage('/files');
  await heading('Log in');
});
