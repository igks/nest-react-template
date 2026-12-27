import { validate } from 'class-validator';
import { IsNewPassword } from './new-password.js';

class Body {
  @IsNewPassword()
  password: unknown;
}

async function problems(password: unknown): Promise<string[]> {
  const errors = await validate(Object.assign(new Body(), { password }));
  return errors.flatMap((error) => Object.values(error.constraints ?? {}));
}

describe('new password rules', () => {
  it.each([
    ['12 characters', 'kvmwqzrtbnxy'],
    ['128 characters', 'kv'.repeat(64)],
    ['128 emoji', '🎉🦊'.repeat(64)],
    ['spaces and symbols', '  two  words \t"\'<>'],
  ])('accepts %s', async (_case, password) => {
    expect(await problems(password)).toEqual([]);
  });

  it.each([
    ['11 characters', 'kvmwqzrtbnx'],
    ['11 emoji', '🦊'.repeat(11)],
    ['129 characters', 'k'.repeat(129)],
    ['nothing', undefined],
    ['a number', 123456789012],
    ['a list', ['kvmwqzrtbnxy']],
  ])('refuses %s', async (_case, password) => {
    expect(await problems(password)).toEqual([
      'password must be text of 12 to 128 characters',
    ]);
  });

  it.each(['qwerty123456', 'QWERTY123456', '1qaz2wsx3edc'])(
    'refuses the common password %s',
    async (password) => {
      expect(await problems(password)).toEqual([
        'password is too common and easy to guess',
      ]);
    },
  );
});
