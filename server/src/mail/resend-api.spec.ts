import { once } from 'node:events';
import {
  createServer,
  type IncomingHttpHeaders,
  type RequestListener,
  type Server,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { json } from 'node:stream/consumers';
import type { AppConfig } from '../config/app-config.js';
import { ResendApi } from './resend-api.js';

const apiToken = 'not-a-real-token';
const mail = {
  kind: 'test',
  to: 'ann@example.test',
  subject: 'A subject',
  text: 'A text with https://app.example/page#token=secret',
};

describe('ResendApi', () => {
  let server: Server;
  let answer: RequestListener;

  beforeEach(async () => {
    server = createServer((request, response) => answer(request, response));
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
  });

  afterEach(() => {
    server.close();
    server.closeAllConnections();
  });

  function send(signal = new AbortController().signal, to = mail.to) {
    const { port } = server.address() as AddressInfo;
    const api = new ResendApi({
      appOrigin: 'https://app.example:8443',
      mail: {
        from: 'no-reply@example.test',
        apiUrl: `http://127.0.0.1:${port}`,
        apiToken,
      },
    } as AppConfig);
    return api.send({ ...mail, to }, 'the-key', signal);
  }

  function answerWith(
    status: number,
    body: unknown = {},
    headers: Record<string, string> = {},
  ) {
    answer = (_request, response) => {
      response.writeHead(status, headers).end(JSON.stringify(body));
    };
  }

  it('sends one mail as plain text', async () => {
    const requests: {
      method?: string;
      url?: string;
      headers: IncomingHttpHeaders;
      body: unknown;
    }[] = [];
    answer = async (request, response) => {
      const { method, url, headers } = request;
      requests.push({ method, url, headers, body: await json(request) });
      response.end('{"id":"1"}');
    };

    expect(await send()).toEqual({ status: 'sent' });

    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      method: 'POST',
      url: '/emails',
      headers: {
        authorization: `Bearer ${apiToken}`,
        'content-type': 'application/json',
        'idempotency-key': 'the-key',
        'user-agent': expect.stringMatching(/./),
      },
    });
    expect(requests[0]!.body).toEqual({
      from: '"app.example" <no-reply@example.test>',
      to: [mail.to],
      subject: mail.subject,
      text: mail.text,
    });
  });

  it.each([
    'a@example.test, b@example.test',
    'a@example.test\r\nBcc: b@b.test',
  ])('never turns %j into two recipients or a header', async (to) => {
    let body: unknown;
    answer = async (request, response) => {
      body = await json(request);
      response.end('{}');
    };
    await send(undefined, to);
    expect(body).toMatchObject({ to: [to] });
    expect(Object.keys(body as object)).toEqual([
      'from',
      'to',
      'subject',
      'text',
    ]);
  });

  it.each([
    [408, undefined, '408'],
    [
      409,
      'concurrent_idempotent_requests',
      '409 concurrent_idempotent_requests',
    ],
    [429, 'rate_limit_exceeded', '429 rate_limit_exceeded'],
    [429, undefined, '429'],
    [500, 'application_error', '500 application_error'],
    [503, undefined, '503'],
  ])('can be tried again after %i %s', async (status, name, reason) => {
    answerWith(status, { name });
    expect(await send()).toEqual({ status: 'failed', reason });
  });

  it.each([
    [400, 'validation_error', '400 validation_error'],
    [401, 'missing_api_key', '401 missing_api_key'],
    [403, 'validation_error', '403 validation_error'],
    [409, 'invalid_idempotent_request', '409 invalid_idempotent_request'],
    [422, 'missing_required_field', '422 missing_required_field'],
    [429, 'daily_quota_exceeded', '429 daily_quota_exceeded'],
    [429, 'monthly_quota_exceeded', '429 monthly_quota_exceeded'],
  ])('is refused for good by %i %s', async (status, name, reason) => {
    answerWith(status, { name });
    expect(await send()).toEqual({ status: 'refused', reason });
  });

  it.each([
    ['3', 3000],
    ['0', 0],
    ['soon', undefined],
    ['-1', undefined],
  ])('reads Retry-After: %s', async (value, retryAfter) => {
    answerWith(429, {}, { 'Retry-After': value });
    expect(await send()).toEqual({
      status: 'failed',
      reason: '429',
      retryAfter,
    });
  });

  it('does not follow a redirect', async () => {
    let requests = 0;
    answer = (_request, response) => {
      requests++;
      response.writeHead(307, { Location: '/elsewhere' }).end();
    };
    expect(await send()).toEqual({ status: 'refused', reason: '307' });
    expect(requests).toBe(1);
  });

  it('repeats nothing of an answer that it does not know', async () => {
    answerWith(422, { name: mail.to, message: `${mail.text} ${apiToken}` });
    expect(await send()).toEqual({ status: 'refused', reason: '422' });
    answer = (_request, response) => {
      response.writeHead(502).end(`<html>${mail.to}</html>`);
    };
    expect(await send()).toEqual({ status: 'failed', reason: '502' });
  });

  it('can be tried again when the server cannot be reached', async () => {
    answer = (request) => request.socket.destroy();
    expect(await send()).toEqual({ status: 'failed', reason: 'no connection' });
  });

  it('stops waiting for a server that never answers', async () => {
    const controller = new AbortController();
    answer = () => controller.abort();
    expect(await send(controller.signal)).toEqual({
      status: 'failed',
      reason: 'no answer in time',
    });
  });

  it('sends nothing when mail is turned off', async () => {
    const api = new ResendApi({
      appOrigin: 'https://app.example',
      mail: null,
    } as AppConfig);
    expect(await api.send(mail, 'key', new AbortController().signal)).toEqual({
      status: 'refused',
      reason: 'mail is turned off',
    });
  });
});
