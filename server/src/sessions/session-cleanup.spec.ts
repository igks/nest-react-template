import { jest } from '@jest/globals';
import { type INestApplicationContext, Logger } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { SessionCleanup } from './session-cleanup.js';
import { SessionsService } from './sessions.service.js';

const minute = 60 * 1000;
const hour = 60 * minute;

describe('SessionCleanup', () => {
  const removeExpired = jest.fn<SessionsService['removeExpired']>();
  let app: INestApplicationContext;

  beforeEach(async () => {
    jest.useFakeTimers({
      now: new Date('2026-01-01T10:30:00Z'),
      doNotFake: ['nextTick', 'setImmediate'],
    });
    removeExpired.mockReset().mockResolvedValue();
    const module = await Test.createTestingModule({
      imports: [ScheduleModule.forRoot()],
      providers: [
        SessionCleanup,
        { provide: SessionsService, useValue: { removeExpired } },
      ],
    }).compile();
    app = await module.init();
  });

  afterEach(async () => {
    await app.close();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('removes expired sessions at the start of every hour', async () => {
    await jest.advanceTimersByTimeAsync(29 * minute);
    expect(removeExpired).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(minute);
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

  it('does not start a cleanup while one is still running', async () => {
    let finish = () => {};
    removeExpired.mockReturnValueOnce(
      new Promise<void>((done) => (finish = done)),
    );
    await jest.advanceTimersByTimeAsync(3 * hour);
    expect(removeExpired).toHaveBeenCalledTimes(1);

    finish();
    await jest.advanceTimersByTimeAsync(hour);
    expect(removeExpired).toHaveBeenCalledTimes(2);
  });

  it('stops on shutdown, after a cleanup that is still running', async () => {
    let finish = () => {};
    removeExpired.mockReturnValueOnce(
      new Promise<void>((done) => (finish = done)),
    );
    await jest.advanceTimersByTimeAsync(hour);

    let stopped = false;
    const stopping = app.close().then(() => (stopped = true));
    await jest.advanceTimersByTimeAsync(2 * hour);
    expect(stopped).toBe(false);
    finish();
    await jest.advanceTimersByTimeAsync(minute);
    await stopping;
    expect(removeExpired).toHaveBeenCalledTimes(1);
  });
});
