import { sessionExpiry } from './session-expiry.js';

const day = 24 * 60 * 60 * 1000;
const start = new Date('2030-01-01T00:00:00.000Z');
const after = (days: number) => new Date(start.getTime() + days * day);

describe('session expiry', () => {
  it.each([
    ['a new session', 0, 7],
    ['a session used on day 5', 5, 12],
    ['a session used on day 23', 23, 30],
    ['a session used on day 29', 29, 30],
  ])('ends %s after 7 idle days, on day 30 at most', (_case, used, end) => {
    expect(sessionExpiry(start, after(used))).toEqual(after(end));
  });
});
