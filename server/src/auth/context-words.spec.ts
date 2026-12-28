import { validate } from 'class-validator';
import { appName, IsNotContextWords } from './context-words.js';

class Body {
  @IsNotContextWords()
  password: unknown;
}

async function problems(password: unknown): Promise<string[]> {
  const errors = await validate(Object.assign(new Body(), { password }));
  return errors.flatMap((error) => Object.values(error.constraints ?? {}));
}

describe('words that are easy to guess for this app', () => {
  it.each([
    appName,
    `${appName.toUpperCase()}_2026!`,
    `${appName.replaceAll('-', '')}.${appName}`,
    `my ${appName} password`,
    'admin.admin.admin',
    'Welcome--Welcome--1',
  ])('refuses %s', async (password) => {
    expect(await problems(password)).toEqual([
      'password is mostly the name of this app or words like "password"',
    ]);
  });

  it.each([
    ['a password without such words', 'kvmwqzrtbnxy'],
    ['such a word next to enough others', `${appName} correct horse`],
    ['symbols only', '!?!?!?!?!?!?'],
    ['another alphabet', 'правильная лошадь'],
    ['a value that is not text', 123456789012],
  ])('does not refuse %s', async (_case, password) => {
    expect(await problems(password)).toEqual([]);
  });
});
