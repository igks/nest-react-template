import { verify } from '@node-rs/argon2';
import { hashPassword } from './password-hasher.js';

describe('password hashing', () => {
  it('uses Argon2id with at least the OWASP minimum', async () => {
    const hash = await hashPassword('correct horse battery');
    const [, algorithm, , settings] = hash.split('$');
    const { m, t, p } = Object.fromEntries(
      settings!.split(',').map((setting) => setting.split('=')),
    );
    expect(algorithm).toBe('argon2id');
    expect(Number(m)).toBeGreaterThanOrEqual(19_456);
    expect(Number(t)).toBeGreaterThanOrEqual(2);
    expect(Number(p)).toBe(1);
  });

  it('salts each hash', async () => {
    const password = 'correct horse battery';
    expect(await hashPassword(password)).not.toBe(await hashPassword(password));
  });

  it('keeps every character of the password', async () => {
    const password = `  Pässwörd 🎉 ${'x'.repeat(100)}`;
    const hash = await hashPassword(password);
    expect(await verify(hash, password)).toBe(true);
    for (const wrong of [
      password.trim(),
      password.toLowerCase(),
      password.slice(0, -1),
    ]) {
      expect(await verify(hash, wrong)).toBe(false);
    }
  });
});
