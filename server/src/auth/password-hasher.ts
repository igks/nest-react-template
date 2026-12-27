import { hash } from '@node-rs/argon2';

const argon2id = 2;

export function hashPassword(password: string): Promise<string> {
  return hash(password, {
    algorithm: argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  });
}
