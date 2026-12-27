import { PassThrough } from 'node:stream';
import { Terminal } from './terminal.js';

describe('terminal questions', () => {
  function open() {
    const input = new PassThrough();
    const output = new PassThrough();
    const terminal = new Terminal(input, output, true);
    const shown = () => {
      let text = '';
      for (let chunk; (chunk = output.read()) !== null;) {
        text += chunk;
      }
      return text;
    };
    return { input, terminal, shown };
  }

  it('shows a normal answer but not a hidden one', async () => {
    const { input, terminal, shown } = open();
    const email = terminal.ask('Email: ');
    input.write('ann@example.test\r');
    expect(await email).toBe('ann@example.test');
    expect(shown()).toContain('ann@example.test');

    const password = terminal.askHidden('New password: ');
    input.write('  some sécret 🎉 \r');
    expect(await password).toBe('  some sécret 🎉 ');
    const text = shown();
    expect(text).toContain('New password: ');
    expect(text).not.toMatch(/some|cret|\*/);
    terminal.close();
  });

  it('fails when the input ends before an answer', async () => {
    const { input, terminal } = open();
    const answer = terminal.askHidden('New password: ');
    input.end();
    await expect(answer).rejects.toThrow('Cancelled');
  });
});
