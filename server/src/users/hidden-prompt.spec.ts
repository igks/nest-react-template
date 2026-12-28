import { PassThrough } from 'node:stream';
import { HiddenPrompt } from './hidden-prompt.js';

describe('HiddenPrompt', () => {
  let input: PassThrough;
  let output: PassThrough;
  let prompt: HiddenPrompt;

  beforeEach(() => {
    input = new PassThrough();
    output = new PassThrough();
    prompt = new HiddenPrompt(input, output);
  });

  afterEach(() => prompt.close());

  const shown = () => output.toArray().then((chunks) => chunks.join(''));

  it('returns what is typed and shows only the question', async () => {
    const first = prompt.ask('New password: ');
    input.write('correct horse');
    input.write('\u007fe battery\r');
    expect(await first).toBe('correct horse battery');

    const second = prompt.ask('Again: ');
    input.write('x y z\r');
    expect(await second).toBe('x y z');

    output.end();
    expect(await shown()).toBe('New password: \nAgain: \n');
  });

  it.each([
    ['Ctrl+C', '\u0003'],
    ['Ctrl+D', '\u0004'],
  ])('stops at %s', async (_case, key) => {
    const answer = prompt.ask('New password: ');
    input.write(key);
    await expect(answer).rejects.toThrow('Cancelled');
  });
});
