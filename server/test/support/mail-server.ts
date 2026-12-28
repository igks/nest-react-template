import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { json } from 'node:stream/consumers';
import { setTimeout } from 'node:timers/promises';

export interface CaughtMail {
  from: string;
  to: string[];
  subject: string;
  text: string;
}

export class MailServer {
  readonly mails: CaughtMail[] = [];
  answer: () => number | Promise<number> = () => 200;

  private constructor(private readonly server: Server) {}

  static async start(): Promise<MailServer> {
    const server = createServer(async (request, response) => {
      mailServer.mails.push((await json(request)) as CaughtMail);
      response.writeHead(await mailServer.answer()).end('{}');
    });
    const mailServer = new MailServer(server);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    return mailServer;
  }

  get config() {
    const { port } = this.server.address() as AddressInfo;
    return {
      from: 'no-reply@example.test',
      apiUrl: `http://127.0.0.1:${port}`,
      apiToken: 'not-a-real-token',
    };
  }

  sentTo(email: string): CaughtMail[] {
    return this.mails.filter(({ to }) => to.includes(email));
  }

  async stop(): Promise<void> {
    this.server.closeAllConnections();
    this.server.close();
    await once(this.server, 'close');
  }
}

export async function until(
  condition: () => boolean | Promise<boolean>,
): Promise<void> {
  const end = Date.now() + 5000;
  while (!(await condition())) {
    if (Date.now() > end) {
      throw new Error('This did not happen within 5 seconds');
    }
    await setTimeout(10);
  }
}
