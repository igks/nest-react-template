import { describe, expect, it, vi } from 'vitest';
import { showServerError } from './form-errors';
import { HttpError } from './http';

const UNREACHABLE = 'The server cannot be reached. Try again later.';

function show(error: unknown) {
  const setError = vi.fn();
  showServerError<{ email: string; password: string }>(
    error,
    ['email', 'password'],
    setError,
  );
  return setError.mock.calls;
}

function refused(...details: string[]) {
  return new HttpError(400, { message: 'Validation failed', details });
}

describe('showServerError', () => {
  it('puts a detail next to the field it starts with', () => {
    expect(show(refused('password is too common'))).toEqual([
      [
        'password',
        { type: 'server', message: 'The password is too common' },
        { shouldFocus: true },
      ],
    ]);
  });

  it('writes the name of a field as words', () => {
    const setError = vi.fn();
    showServerError<{ newPassword: string }>(
      refused('newPassword is too common'),
      ['newPassword'],
      setError,
    );
    expect(setError.mock.calls[0]?.[1].message).toBe(
      'The new password is too common',
    );
  });

  it('focuses the first field of the form, whatever the order of the details', () => {
    const calls = show(refused('password is too common', 'email is wrong'));
    expect(calls.map(([field, , options]) => [field, options])).toEqual([
      ['email', { shouldFocus: true }],
      ['password', { shouldFocus: false }],
    ]);
  });

  it('joins several details of one field', () => {
    const calls = show(refused('email is wrong', 'email is too long'));
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[1].message).toBe(
      'The email is wrong. The email is too long',
    );
  });

  it('shows all other details above the button', () => {
    const calls = show(refused('emails are closed', 'email is wrong'));
    expect(calls.map(([field, { message }]) => [field, message])).toEqual([
      ['email', 'The email is wrong'],
      ['root.server', 'emails are closed'],
    ]);
  });

  it('shows the message when there are no details', () => {
    const error = new HttpError(401, { message: 'Wrong email or password' });
    expect(show(error)).toEqual([
      ['root.server', { type: 'server', message: 'Wrong email or password' }],
    ]);
  });

  it.each([new TypeError('Failed to fetch'), new HttpError(503, {})])(
    'says that the server cannot be reached for %s',
    (error) => {
      expect(show(error)).toEqual([
        ['root.server', { type: 'server', message: UNREACHABLE }],
      ]);
    },
  );
});
