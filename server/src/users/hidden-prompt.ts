import { createInterface, type Interface } from 'node:readline';
import { Writable } from 'node:stream';

export class HiddenPrompt {
  private readonly lines: Interface;
  private closed = false;

  constructor(
    input: NodeJS.ReadableStream,
    private readonly output: NodeJS.WritableStream,
  ) {
    const nowhere = new Writable({
      write: (_chunk, _encoding, done) => done(),
    });
    this.lines = createInterface({
      input,
      output: nowhere,
      terminal: true,
      historySize: 0,
    });
    this.lines.once('close', () => {
      this.closed = true;
    });
  }

  async ask(question: string): Promise<string> {
    this.output.write(question);
    try {
      return await new Promise((resolve, reject) => {
        const cancel = () => reject(new Error('Cancelled'));
        if (this.closed) {
          return cancel();
        }
        this.lines.once('close', cancel);
        this.lines.question('', (answer) => {
          this.lines.off('close', cancel);
          resolve(answer);
        });
      });
    } finally {
      this.output.write('\n');
    }
  }

  close(): void {
    this.lines.close();
  }
}
