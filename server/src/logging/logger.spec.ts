import { createLogger, currentRequest } from './logger.js';
import { NestLogger } from './nest-logger.js';

describe('logger', () => {
  let lines: Record<string, unknown>[];
  let logger: ReturnType<typeof createLogger>;

  beforeEach(() => {
    lines = [];
    logger = createLogger({ write: (line) => lines.push(JSON.parse(line)) });
  });

  it('removes secrets at any depth', () => {
    logger.info({
      password: 's1',
      headers: { Authorization: 's2', 'Set-Cookie': ['s3'], host: 'kept' },
      list: [{ refreshToken: 's4', deep: { clientSecret: 's5' } }],
    });
    expect(lines[0]).toMatchObject({
      password: '[redacted]',
      headers: { host: 'kept' },
    });
    expect(JSON.stringify(lines)).not.toMatch(/s[1-5]"/);
  });

  it('adds the ID of the current request', async () => {
    await currentRequest.run({ requestId: 'some-id' }, async () => {
      await Promise.resolve();
      logger.info('inside');
    });
    logger.info('outside');
    expect(lines[0]).toMatchObject({ requestId: 'some-id', msg: 'inside' });
    expect(lines[1]).not.toHaveProperty('requestId');
  });

  it('describes the errors inside an AggregateError', () => {
    logger.error(new AggregateError([new Error('one')], 'all failed'));
    expect(lines[0]).toMatchObject({
      err: { message: 'all failed', errors: [{ message: 'one' }] },
    });
  });

  it('writes framework messages as JSON', () => {
    const nest = new NestLogger(logger);
    nest.log('started', 'NestApplication');
    nest.error(new Error('broken'), undefined, 'SomeService');
    nest.error('failed', 'the stack', 'OtherService');
    nest.warn({ token: 's1', kept: true }, 'Context');
    expect(lines).toMatchObject([
      { level: 'info', msg: 'started', context: 'NestApplication' },
      { level: 'error', context: 'SomeService', err: { message: 'broken' } },
      { level: 'error', msg: 'failed', details: ['the stack'] },
      { level: 'warn', data: { token: '[redacted]', kept: true } },
    ]);
  });
});
