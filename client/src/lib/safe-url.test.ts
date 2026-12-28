import { describe, expect, it } from 'vitest';
import { safeUrl } from './safe-url';

describe('safeUrl', () => {
  it.each([
    ['http://example.test/a?b=c#d', 'http://example.test/a?b=c#d'],
    ['https://example.test', 'https://example.test/'],
    ['HTTPS://Example.test/A', 'https://example.test/A'],
    ['  https://example.test/  ', 'https://example.test/'],
    ['mailto:ann@example.test', 'mailto:ann@example.test'],
    [
      'https://example.test/?next=javascript:alert(1)',
      'https://example.test/?next=javascript:alert(1)',
    ],
  ])('allows %j', (input, expected) => {
    expect(safeUrl(input)).toBe(expected);
  });

  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    '  javascript:alert(1)',
    '\u0000\u0001\u001fjavascript:alert(1)',
    'java\tscript:alert(1)',
    'java\r\nscript:alert(1)',
    'javascript\n:alert(1)',
    'javascript://example.test/%0Aalert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'blob:https://example.test/1',
    'file:///etc/passwd',
  ])('refuses %j', (input) => {
    expect(safeUrl(input)).toBeNull();
  });

  it.each(['', '/path', '//example.test', 'example.test', 'https://'])(
    'refuses %j, which is not a full address',
    (input) => {
      expect(safeUrl(input)).toBeNull();
    },
  );
});
