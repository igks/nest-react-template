import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { samples } from '../../test/support/sample-files.js';
import { hasAllowedExtension, readFileType } from './file-types.js';

describe('allowed file types', () => {
  let folder: string;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'file-types-'));
  });

  afterEach(() => {
    rmSync(folder, { recursive: true });
  });

  function typeOf(name: string, content: Buffer | string) {
    const path = join(folder, 'content');
    writeFileSync(path, content);
    return readFileType(name, path);
  }

  it.each([
    ['a.jpg', samples.jpeg, 'image/jpeg'],
    ['a.jpeg', samples.jpeg, 'image/jpeg'],
    ['A.JPG', samples.jpeg, 'image/jpeg'],
    ['a.png', samples.png, 'image/png'],
    ['a.png', samples.animatedPng, 'image/png'],
    ['a.webp', samples.webp, 'image/webp'],
    ['a.pdf', samples.pdf, 'application/pdf'],
  ])('knows %s', async (name, content, type) => {
    expect(hasAllowedExtension(name)).toBe(true);
    expect(await typeOf(name, content)).toBe(type);
  });

  it.each([
    ['another allowed type', samples.jpeg],
    ['HTML', '<!doctype html><script>alert(1)</script>'],
    ['SVG', '<svg xmlns="http://www.w3.org/2000/svg"/>'],
    ['text', 'hello'],
    ['nothing', ''],
    ['only the first bytes of a picture', samples.png.subarray(0, 8)],
  ])('refuses %s with the name of a PNG', async (_what, content) => {
    expect(await typeOf('a.png', content)).toBeNull();
  });

  it.each(['a.svg', 'a.html', 'a.png.exe', 'png', 'a.', 'a.constructor'])(
    'refuses the name %s',
    async (name) => {
      expect(hasAllowedExtension(name)).toBe(false);
      expect(await typeOf(name, samples.png)).toBeNull();
    },
  );
});
