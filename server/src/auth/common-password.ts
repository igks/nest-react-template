import { readFileSync } from 'node:fs';
import { registerDecorator } from 'class-validator';

const commonPasswords = new Set(
  readFileSync(new URL('./common-passwords.txt', import.meta.url), 'utf8')
    .trimEnd()
    .split('\n'),
);

export function isCommonPassword(password: string): boolean {
  return commonPasswords.has(password.toLowerCase());
}

export function IsNotCommonPassword(): PropertyDecorator {
  return (target, propertyKey) => {
    registerDecorator({
      name: 'isNotCommonPassword',
      target: target.constructor,
      propertyName: propertyKey as string,
      validator: {
        validate: (value: unknown) =>
          typeof value !== 'string' || !isCommonPassword(value),
        defaultMessage: () => '$property is too common and easy to guess',
      },
    });
  };
}
