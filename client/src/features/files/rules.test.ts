import { describe, expect, it } from 'vitest';
import { formatSize, maxFileBytes, whyRefused } from './rules';

const megabyte = 1024 * 1024;

function file(name: string, size = 10): File {
  const content = new File(['x'], name);
  Object.defineProperty(content, 'size', { value: size });
  return content;
}

describe('whyRefused', () => {
  it.each(['a.jpg', 'a.JPEG', 'a.b.png', 'a.webp', 'a.pdf'])(
    'accepts %s',
    (name) => {
      expect(whyRefused(file(name, maxFileBytes))).toBeNull();
    },
  );

  it.each(['a.txt', 'a.png.exe', 'png', 'a.svg', ''])(
    'refuses the name "%s"',
    (name) => {
      expect(whyRefused(file(name))).toBe(
        'Only JPEG, PNG, WebP and PDF files are allowed',
      );
    },
  );

  it('refuses a file over 10 MB', () => {
    expect(whyRefused(file('a.png', maxFileBytes + 1))).toBe(
      'The file is larger than 10 MB',
    );
  });
});

describe('formatSize', () => {
  it.each([
    [0, '0 KB'],
    [1, '1 KB'],
    [2000, '2 KB'],
    [megabyte - 1, '1 MB'],
    [1.25 * megabyte, '1.3 MB'],
    [200 * megabyte, '200 MB'],
  ])('writes %d bytes as %s', (bytes, text) => {
    expect(formatSize(bytes)).toBe(text);
  });
});
