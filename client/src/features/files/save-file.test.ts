import { afterEach, expect, it, vi } from 'vitest';
import { saveFile } from './save-file';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('gives the browser the file under its name and frees the memory later', () => {
  vi.useFakeTimers();
  URL.createObjectURL = vi.fn(() => 'blob:some-file');
  URL.revokeObjectURL = vi.fn();
  const clicked: [string, string][] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicked.push([this.href, this.download]);
  });
  const content = new Blob(['x']);

  saveFile('café "1".png', content);

  expect(URL.createObjectURL).toHaveBeenCalledWith(content);
  expect(clicked).toEqual([['blob:some-file', 'café "1".png']]);
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  vi.runAllTimers();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:some-file');
  expect(document.querySelector('a')).toBeNull();
});
