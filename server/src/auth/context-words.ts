import { registerDecorator } from 'class-validator';

export const appName = 'nest-react-template';

const contextWords = [
  appName.replaceAll('-', ''),
  ...appName.split('-').filter((word) => word.length > 2),
  'todo',
  'password',
  'passwort',
  'welcome',
  'login',
  'admin',
];

const enoughOtherCharacters = 8;

export function isMostlyContextWords(password: string): boolean {
  const characters = password.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const others = contextWords
    .toSorted((a, b) => b.length - a.length)
    .reduce((rest, word) => rest.replaceAll(word, ''), characters);
  return others !== characters && others.length < enoughOtherCharacters;
}

export function IsNotContextWords(): PropertyDecorator {
  return (target, propertyKey) => {
    registerDecorator({
      name: 'isNotContextWords',
      target: target.constructor,
      propertyName: propertyKey as string,
      validator: {
        validate: (value: unknown) =>
          typeof value !== 'string' || !isMostlyContextWords(value),
        defaultMessage: () =>
          '$property is mostly the name of this app or words like "password"',
      },
    });
  };
}
