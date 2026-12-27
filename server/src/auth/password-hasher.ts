import { randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';

const argon2id = 2;
const options = {
  algorithm: argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

export function hashPassword(password: string): Promise<string> {
  return hash(password, options);
}

const unusedHash = hashPassword(randomBytes(32).toString('base64'));

export async function verifyPassword(
  passwordHash: string | undefined,
  password: string,
): Promise<boolean> {
  const matches = await verify(passwordHash ?? (await unusedHash), password);
  return matches && passwordHash !== undefined;
}
