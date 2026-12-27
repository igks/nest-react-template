import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import { SessionCleanup } from './session-cleanup.js';
import type { SessionsService } from './sessions.service.js';

const hour = 60 * 60 * 1000;

describe('SessionCleanup', () => {
  const removeExpired = jest.fn<SessionsService['removeExpired']>();
  let cleanup: SessionCleanup;

  beforeEach(() => {
    jest.useFakeTimers();
    removeExpired.mockReset().mockResolvedValue();
    cleanup = new SessionCleanup({
      removeExpired,
    } as unknown as SessionsService);
    cleanup.onApplicationBootstrap();
  });

  afterEach(async () => {
    await cleanup.onModuleDestroy();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('removes expired sessions every hour', async () => {
    await jest.advanceTimersByTimeAsync(hour - 1);
    expect(removeExpired).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(removeExpired).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(hour);
    expect(removeExpired).toHaveBeenCalledTimes(2);
  });

  it('logs a failure and tries again an hour later', async () => {
    const logged = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const failure = new Error('MySQL is down');
    removeExpired.mockRejectedValueOnce(failure);

    await jest.advanceTimersByTimeAsync(hour);
    expect(logged).toHaveBeenCalledWith(failure);
    await jest.advanceTimersByTimeAsync(hour);
    expect(removeExpired).toHaveBeenCalledTimes(2);
    expect(logged).toHaveBeenCalledTimes(1);
  });

  it('stops on shutdown, after a cleanup that is still running', async () => {
    let finish = () => {};
    removeExpired.mockReturnValueOnce(
      new Promise<void>((done) => (finish = done)),
    );
    await jest.advanceTimersByTimeAsync(hour);

    let stopped = false;
    const stopping = cleanup.onModuleDestroy().then(() => (stopped = true));
    await jest.advanceTimersByTimeAsync(2 * hour);
    expect(stopped).toBe(false);
    finish();
    await stopping;
    expect(removeExpired).toHaveBeenCalledTimes(1);
  });
});
