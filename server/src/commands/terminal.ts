import { createInterface } from 'node:readline/promises';
import { type Readable, Writable } from 'node:stream';

export class Terminal {
  private hidden = false;
  private readonly closed = new AbortController();
  private readonly lines;

  constructor(
    input: Readable,
    private readonly output: Writable,
    terminal: boolean,
  ) {
    this.lines = createInterface({
      input,
      output: new Writable({
        write: (chunk, encoding, done) => {
          if (!this.hidden) {
            output.write(chunk, encoding);
          }
          done();
        },
      }),
      terminal,
      historySize: 0,
    });
    this.lines.once('close', () => this.closed.abort());
  }

  async ask(question: string): Promise<string> {
    try {
      return await this.lines.question(question, {
        signal: this.closed.signal,
      });
    } catch (cause) {
      throw new Error('Cancelled', { cause });
    }
  }

  async askHidden(question: string): Promise<string> {
    this.output.write(question);
    this.hidden = true;
    try {
      return await this.ask('');
    } finally {
      this.hidden = false;
      this.output.write('\n');
    }
  }

  close(): void {
    this.lines.close();
  }
}
