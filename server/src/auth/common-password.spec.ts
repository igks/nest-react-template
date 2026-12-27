import { validate } from 'class-validator';
import { IsNotCommonPassword } from './common-password.js';

class Body {
  @IsNotCommonPassword()
  password: unknown;
}

async function problems(password: unknown): Promise<string[]> {
  const errors = await validate(Object.assign(new Body(), { password }));
  return errors.flatMap((error) => Object.values(error.constraints ?? {}));
}

describe('common passwords', () => {
  it.each(['123456789012', 'qwerty123456', 'QWERTY123456', '1qaz2wsx3edc'])(
    'refuses %s',
    async (password) => {
      expect(await problems(password)).toEqual([
        'password is too common and easy to guess',
      ]);
    },
  );

  it.each([
    ['an unlisted password', 'kvmwqzrtbnxy'],
    ['a listed password with more characters', '123456789012-kvmwqz'],
    ['a value that is not text', 123456789012],
  ])('does not refuse %s', async (_case, password) => {
    expect(await problems(password)).toEqual([]);
  });
});
