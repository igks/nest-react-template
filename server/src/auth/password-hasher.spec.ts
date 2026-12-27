import { hashPassword, verifyPassword } from './password-hasher.js';

describe('password hashing', () => {
  it('uses Argon2id with at least the OWASP minimum and a random salt', async () => {
    const hash = await hashPassword('correct horse battery');
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(await hashPassword('correct horse battery')).not.toBe(hash);
  });

  it('accepts only the exact password', async () => {
    const password = `  Pässwörd 🎉 ${'x'.repeat(100)}`;
    const hash = await hashPassword(password);
    expect(await verifyPassword(hash, password)).toBe(true);
    for (const wrong of [
      password.trim(),
      password.toLowerCase(),
      password.slice(0, -1),
      '',
    ]) {
      expect(await verifyPassword(hash, wrong)).toBe(false);
    }
  });

  it('refuses every password for an account that does not exist', async () => {
    expect(await verifyPassword(undefined, 'correct horse battery')).toBe(
      false,
    );
  });
});
