import { readFileSync } from 'node:fs';
import { registerDecorator, type ValidationArguments } from 'class-validator';

export const passwordLength = { min: 12, max: 128 };

const commonPasswords = new Set(
  readFileSync(new URL('./common-passwords.txt', import.meta.url), 'utf8')
    .trimEnd()
    .split('\n'),
);

export function newPasswordProblem(password: unknown): string | undefined {
  const { min, max } = passwordLength;
  const length = typeof password === 'string' ? [...password].length : 0;
  if (typeof password !== 'string' || length < min || length > max) {
    return `must be text of ${min} to ${max} characters`;
  }
  return commonPasswords.has(password.toLowerCase())
    ? 'is too common and easy to guess'
    : undefined;
}

export function IsNewPassword(): PropertyDecorator {
  return (target, propertyKey) => {
    registerDecorator({
      name: 'isNewPassword',
      target: target.constructor,
      propertyName: propertyKey as string,
      validator: {
        validate: (value: unknown) => newPasswordProblem(value) === undefined,
        defaultMessage: (args?: ValidationArguments) =>
          `$property ${newPasswordProblem(args?.value)}`,
      },
    });
  };
}
