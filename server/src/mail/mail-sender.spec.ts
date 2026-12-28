import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import { MailSender } from './mail-sender.js';
import type { ResendApi, SendResult } from './resend-api.js';

const second = 1000;
const mail = {
  kind: 'test',
  to: 'ann@example.test',
  subject: 'A subject',
  text: 'a secret link',
};
const failed: SendResult = { status: 'failed', reason: '503' };
const sent: SendResult = { status: 'sent' };

describe('MailSender', () => {
  const send = jest.fn<ResendApi['send']>();
  let sender: MailSender;
  let times: number[];
  let start: number;
  let logged: jest.SpiedFunction<Logger['error']>;

  beforeEach(() => {
    jest.useFakeTimers();
    start = Date.now();
    times = [];
    send.mockReset();
    logged = jest.spyOn(Logger.prototype, 'error').mockReturnValue();
    sender = new MailSender({ send } as unknown as ResendApi);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  function answerWith(...results: SendResult[]) {
    send.mockImplementation(async () => {
      times.push((Date.now() - start) / second);
      return results.length > 1 ? results.shift()! : results[0]!;
    });
  }

  function neverAnswer() {
    send.mockImplementation((_mail, _key, signal) => {
      times.push((Date.now() - start) / second);
      return new Promise((resolve) => {
        signal.addEventListener('abort', () =>
          resolve({ status: 'failed', reason: 'no answer in time' }),
        );
      });
    });
  }

  function follow(sending: Promise<boolean>) {
    const state: { result?: boolean; endedAt?: number } = {};
    void sending.then((result) => {
      state.result = result;
      state.endedAt = (Date.now() - start) / second;
    });
    return state;
  }

  it('sends at once', async () => {
    answerWith(sent);
    expect(await sender.send(mail)).toBe(true);
    expect(times).toEqual([0]);
    expect(logged).not.toHaveBeenCalled();
  });

  it('tries again with growing delays and the same key', async () => {
    answerWith(failed, failed, failed, failed, sent);
    const state = follow(sender.send(mail));
    await jest.advanceTimersByTimeAsync(60 * second);
    expect(times).toEqual([0, 2, 6, 14, 30]);
    expect(state.result).toBe(true);
    expect(new Set(send.mock.calls.map(([, key]) => key)).size).toBe(1);
  });

  it('gives each mail its own key', async () => {
    answerWith(sent);
    await sender.send(mail);
    await sender.send(mail);
    const [[, first], [, second]] = send.mock.calls as [
      Parameters<ResendApi['send']>,
      Parameters<ResendApi['send']>,
    ];
    expect(first).not.toBe(second);
  });

  it('gives up after the fifth attempt and logs no address or text', async () => {
    answerWith(failed);
    const state = follow(sender.send(mail));
    await jest.advanceTimersByTimeAsync(120 * second);
    expect(times).toHaveLength(5);
    expect(state).toEqual({ result: false, endedAt: 30 });
    expect(logged.mock.calls).toEqual([
      [{ event: 'mail given up', kind: 'test', reason: '503' }],
    ]);
  });

  it('gives up at once when the mail is refused', async () => {
    answerWith({ status: 'refused', reason: '401' });
    expect(await sender.send(mail)).toBe(false);
    expect(times).toEqual([0]);
    expect(logged).toHaveBeenCalledTimes(1);
  });

  it('waits as long as the server asks for, but never less than planned', async () => {
    answerWith(
      { ...failed, retryAfter: 10 * second },
      { ...failed, retryAfter: 0 },
      sent,
    );
    follow(sender.send(mail));
    await jest.advanceTimersByTimeAsync(60 * second);
    expect(times).toEqual([0, 10, 14]);
  });

  it('gives up at once when the server asks for too long', async () => {
    answerWith({ ...failed, retryAfter: 55 * second });
    expect(await sender.send(mail)).toBe(false);
    expect(times).toEqual([0]);
  });

  it('ends an attempt after 10 seconds, and everything after 55', async () => {
    neverAnswer();
    const state = follow(sender.send(mail));
    await jest.advanceTimersByTimeAsync(120 * second);
    expect(times).toEqual([0, 12, 26, 44]);
    expect(state).toEqual({ result: false, endedAt: 54 });
  });

  it('ends a running attempt after 55 seconds', async () => {
    neverAnswer();
    send.mockResolvedValueOnce({ ...failed, retryAfter: 50 * second });
    const state = follow(sender.send(mail));
    await jest.advanceTimersByTimeAsync(120 * second);
    expect(times).toEqual([50]);
    expect(state).toEqual({ result: false, endedAt: 55 });
  });

  it('has at most 100 mails under way', async () => {
    neverAnswer();
    for (let count = 0; count < 100; count++) {
      void sender.send(mail);
    }
    expect(await sender.send(mail)).toBe(false);
    expect(send).toHaveBeenCalledTimes(100);
    expect(logged.mock.calls).toEqual([
      [{ event: 'mail given up', kind: 'test', reason: 'too many mails' }],
    ]);
    await jest.advanceTimersByTimeAsync(60 * second);
    answerWith(sent);
    expect(await sender.send(mail)).toBe(true);
  });

  it('never rejects', async () => {
    send.mockRejectedValue(new Error(`broken for ${mail.to}`));
    expect(await sender.send(mail)).toBe(false);
    expect(logged.mock.calls).toEqual([
      [{ event: 'mail given up', kind: 'test', reason: 'unexpected error' }],
    ]);
  });

  describe('on shutdown', () => {
    it('stops waiting for the next attempt', async () => {
      answerWith(failed);
      const state = follow(sender.send(mail));
      await jest.advanceTimersByTimeAsync(second);
      sender.beforeApplicationShutdown();
      await sender.onApplicationShutdown();
      expect(state).toEqual({ result: false, endedAt: 1 });
      expect(times).toEqual([0]);
      expect(jest.getTimerCount()).toBe(0);
    });

    it('lets a running attempt finish, and starts no other', async () => {
      neverAnswer();
      const state = follow(sender.send(mail));
      await jest.advanceTimersByTimeAsync(second);
      sender.beforeApplicationShutdown();
      let stopped = false;
      void sender.onApplicationShutdown().then(() => (stopped = true));
      await jest.advanceTimersByTimeAsync(5 * second);
      expect(stopped).toBe(false);
      await jest.advanceTimersByTimeAsync(60 * second);
      expect(stopped).toBe(true);
      expect(state).toEqual({ result: false, endedAt: 10 });
      expect(times).toEqual([0]);
    });

    it('still tries a mail once that a last request asks for', async () => {
      sender.beforeApplicationShutdown();
      answerWith(sent);
      expect(await sender.send(mail)).toBe(true);
    });
  });
});
